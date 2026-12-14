pub mod auth;
pub mod config;
pub mod db;
pub mod domain;
pub mod error;
pub mod http;
pub mod nginxgen;
pub mod state;
pub mod sync;

use std::sync::{Arc, RwLock};

use tokio::sync::Semaphore;

use crate::{
    auth::{hash_password, LoginLockout, RateLimiter, SessionHashes},
    config::Config,
    db::Db,
    error::ApiError,
    state::AppState,
};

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
    let mut gateway = sync::publish(&apps, generated.as_deref()).await?;
    if generated.is_some() && !gateway.reload_ok {
        for _ in 0..12 {
            tokio::time::sleep(std::time::Duration::from_secs(1)).await;
            gateway = sync::publish(&apps, generated.as_deref()).await?;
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
    Ok(AppState {
        login_limiter: Arc::new(RateLimiter::new(config.login_rate_limit, 60)),
        login_lockout: Arc::new(LoginLockout::standard()),
        register_limiter: Arc::new(RateLimiter::new(config.register_rate_limit, 60)),
        admin_limiter: Arc::new(RateLimiter::new(config.admin_rate_limit, 60)),
        config: Arc::new(config),
        db: Arc::new(db),
        apps: Arc::new(RwLock::new(apps)),
        apps_lock: Arc::new(tokio::sync::Mutex::new(())),
        session_hashes: Arc::new(SessionHashes::from_list(session_hashes)),
        password_slots: Arc::new(Semaphore::new(2)),
        dummy_hash,
        gateway: Arc::new(RwLock::new(gateway)),
    })
}
