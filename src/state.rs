use std::sync::{Arc, RwLock};

use tokio::sync::{Mutex, Semaphore};

use crate::{
    auth::{LoginLockout, RateLimiter, SessionHashes},
    config::Config,
    db::Db,
    domain::AppView,
    sync::GatewayStatus,
};

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Db>,
    pub config: Arc<Config>,
    pub login_limiter: Arc<RateLimiter>,
    pub login_lockout: Arc<LoginLockout>,
    pub register_limiter: Arc<RateLimiter>,
    pub admin_limiter: Arc<RateLimiter>,
    pub apps: Arc<RwLock<Vec<AppView>>>,
    pub apps_lock: Arc<Mutex<()>>,
    pub session_hashes: Arc<SessionHashes>,
    pub password_slots: Arc<Semaphore>,
    pub dummy_hash: String,
    pub gateway: Arc<RwLock<GatewayStatus>>,
}
