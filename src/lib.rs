pub mod auth;
pub mod config;
pub mod db;
pub mod domain;
pub mod error;
pub mod http;
pub mod nginxgen;
pub mod state;
pub mod sync;
pub mod usage;

use std::{
    sync::{Arc, RwLock},
    time::Duration,
};

use tokio::{
    sync::Semaphore,
    time::{interval, MissedTickBehavior},
};

use crate::{
    auth::{hash_password, AuthzCache, EventDedup, LoginLockout, RateLimiter, SessionHashes},
    config::Config,
    db::Db,
    error::ApiError,
    state::AppState,
    usage::UsageBuffer,
};

const USAGE_FLUSH_EVERY: Duration = Duration::from_secs(5);
const PRUNE_EVERY: Duration = Duration::from_secs(3600);
// 库里按 24 小时去重，进程内略短一点，跨天的第一次不会被挡掉。
const ALLOW_EVENT_WINDOW: Duration = Duration::from_secs(23 * 3600);
// 和「一次访问」的间隔一致：同一次访问里反复被拒只记一条。
const DENY_EVENT_WINDOW: Duration = Duration::from_secs(30 * 60);

pub fn load_config() -> Result<Config, String> {
    Config::from_env()
}

pub async fn open_db(config: &Config) -> Result<Db, ApiError> {
    Db::connect(config).await
}

pub async fn app_state(config: Config, db: Db) -> Result<AppState, ApiError> {
    let apps = db.list_apps().await?;
    if let Some(app) = apps
        .iter()
        .find(|app| !crate::domain::one_segment_prefix(&app.path_prefix))
    {
        return Err(ApiError::Internal(format!(
            "试用路径只能是一层，例如 /notes/：{}",
            app.path_prefix
        )));
    }
    let prefixes: Vec<String> = apps.iter().map(|app| app.path_prefix.clone()).collect();
    if let Some((left, right)) = crate::domain::first_conflicting_pair(&prefixes) {
        return Err(ApiError::Internal(format!(
            "试用路径不能互相包含：{left} 与 {right}"
        )));
    }
    let session_hashes = db.list_live_session_hashes().await?;
    let dummy_hash = hash_password("timing-equalizer")?;
    let generated = config.nginx_generated_dir.clone();
    let boot_wait = std::time::Duration::from_secs(2);
    let mut gateway = sync::publish_with_timeout(&apps, generated.as_deref(), boot_wait).await?;
    if generated.is_some() && !gateway.reload_ok {
        for _ in 0..15 {
            tokio::time::sleep(std::time::Duration::from_secs(1)).await;
            gateway = sync::publish_with_timeout(&apps, generated.as_deref(), boot_wait).await?;
            if gateway.reload_ok {
                break;
            }
        }
    }
    if !gateway.reload_ok && generated.is_some() {
        return Err(ApiError::Internal(
            gateway
                .last_error
                .clone()
                .unwrap_or_else(|| "启动时 Nginx 没有接受路由".to_string()),
        ));
    }
    let authz_cache = Arc::new(AuthzCache::new(config.authz_ok_cache_seconds));
    Ok(AppState {
        login_limiter: Arc::new(RateLimiter::new(config.login_rate_limit, 60)),
        login_lockout: Arc::new(LoginLockout::standard()),
        register_limiter: Arc::new(RateLimiter::new(config.register_rate_limit, 60)),
        admin_limiter: Arc::new(RateLimiter::new(config.admin_rate_limit, 60)),
        config: Arc::new(config),
        db: Arc::new(db),
        apps: Arc::new(RwLock::new(Arc::new(apps))),
        apps_lock: Arc::new(tokio::sync::Mutex::new(())),
        session_hashes: Arc::new(SessionHashes::from_list(session_hashes)),
        authz_cache,
        allow_dedup: Arc::new(EventDedup::new(ALLOW_EVENT_WINDOW)),
        deny_dedup: Arc::new(EventDedup::new(DENY_EVENT_WINDOW)),
        usage: Arc::new(UsageBuffer::new()),
        usage_flush: Arc::new(tokio::sync::Mutex::new(())),
        password_slots: Arc::new(Semaphore::new(2)),
        dummy_hash,
        gateway: Arc::new(RwLock::new(gateway)),
    })
}

/// 两个后台任务：定时写入试用记录，每小时清一次过期的失败事件。
pub fn spawn_maintenance(state: &AppState) {
    let usage = state.clone();
    tokio::spawn(async move {
        let mut tick = interval(USAGE_FLUSH_EVERY);
        tick.set_missed_tick_behavior(MissedTickBehavior::Delay);
        loop {
            tick.tick().await;
            usage.flush_usage().await;
        }
    });
    let events = state.clone();
    tokio::spawn(async move {
        let mut tick = interval(PRUNE_EVERY);
        tick.set_missed_tick_behavior(MissedTickBehavior::Delay);
        loop {
            tick.tick().await;
            if let Err(error) = events.db.prune_failures().await {
                tracing::warn!(%error, "prune failure events");
            }
        }
    });
}
