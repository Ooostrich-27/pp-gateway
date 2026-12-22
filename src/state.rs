use std::{
    sync::{Arc, RwLock},
    time::{SystemTime, UNIX_EPOCH},
};

use tokio::sync::{Mutex, Semaphore};

use crate::{
    auth::{AuthzCache, EventDedup, LoginLockout, RateLimiter, SessionHashes},
    config::Config,
    db::Db,
    domain::AppView,
    error::ApiError,
    sync::GatewayStatus,
    usage::UsageBuffer,
};

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Db>,
    pub config: Arc<Config>,
    pub login_limiter: Arc<RateLimiter>,
    pub login_lockout: Arc<LoginLockout>,
    pub register_limiter: Arc<RateLimiter>,
    pub admin_limiter: Arc<RateLimiter>,
    pub apps: Arc<RwLock<Arc<Vec<AppView>>>>,
    pub apps_lock: Arc<Mutex<()>>,
    pub session_hashes: Arc<SessionHashes>,
    pub authz_cache: Arc<AuthzCache>,
    pub allow_dedup: Arc<EventDedup>,
    pub deny_dedup: Arc<EventDedup>,
    pub usage: Arc<UsageBuffer>,
    pub usage_flush: Arc<Mutex<()>>,
    pub password_slots: Arc<Semaphore>,
    pub dummy_hash: String,
    pub gateway: Arc<RwLock<GatewayStatus>>,
}

impl AppState {
    pub fn record_usage(&self, user_id: i64, app_id: i64) {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|elapsed| elapsed.as_secs() as i64)
            .unwrap_or(0);
        let allow_event = self.allow_dedup.first_in_window(user_id, app_id);
        self.usage.record(user_id, app_id, allow_event, now);
    }

    /// 把攒下的放行写进库。写不进去就放回去，下一轮再试。
    pub async fn flush_usage(&self) {
        // 看板读取和定时任务可能同时来。排队，后来的那个返回时数据一定已经落库。
        let _flushing = self.usage_flush.lock().await;
        let mut database_down = false;
        for delta in self.usage.drain() {
            if database_down {
                self.usage.merge(delta);
                continue;
            }
            match self.db.add_usage(&delta).await {
                Ok(()) => {
                    if !delta.allow_event {
                        continue;
                    }
                    if let Err(error) = self.db.log_daily_allow(delta.user_id, delta.app_id).await {
                        tracing::warn!(%error, "authz_allow event");
                    }
                }
                // 用户或原型的行没了，留着也永远写不进去。
                Err(ApiError::NotFound(_)) => {}
                Err(error) => {
                    tracing::warn!(%error, "app_usage");
                    database_down = true;
                    self.usage.merge(delta);
                }
            }
        }
    }
}
