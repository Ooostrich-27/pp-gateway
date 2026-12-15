use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex, RwLock,
    },
    time::{Duration, Instant},
};

const MAX_AUTHZ_ENTRIES: usize = 4096;
const MAX_ALLOW_TRACKER_ENTRIES: usize = 4096;
const ALLOW_EVENT_DEDUP_SECS: u64 = 23 * 3600;

#[derive(Debug, Clone)]
pub struct CachedAuthz {
    pub user_id: i64,
    pub role: String,
    pub allowed: bool,
    pub expires_at: Instant,
}

pub struct AuthzCacheInsert<'a> {
    pub token_hash: &'a str,
    pub app_id: i64,
    pub user_id: i64,
    pub role: &'a str,
    pub allowed: bool,
    pub max_remaining: Option<Duration>,
    pub expected_generation: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct AuthzKey {
    token_hash: String,
    app_id: i64,
}

/// 进程内短 TTL 鉴权缓存。在单进程架构下由后台管理写操作即时失效。
pub struct AuthzCache {
    ttl: Duration,
    generation: AtomicU64,
    entries: RwLock<HashMap<AuthzKey, CachedAuthz>>,
}

impl AuthzCache {
    pub fn new(cache_seconds: u32) -> Self {
        Self {
            ttl: Duration::from_secs(u64::from(cache_seconds.min(5))),
            generation: AtomicU64::new(0),
            entries: RwLock::new(HashMap::new()),
        }
    }

    pub fn generation(&self) -> u64 {
        self.generation.load(Ordering::Acquire)
    }

    pub fn enabled(&self) -> bool {
        !self.ttl.is_zero()
    }

    pub fn get(&self, token_hash: &str, app_id: i64) -> Option<CachedAuthz> {
        if !self.enabled() {
            return None;
        }
        let now = Instant::now();
        let guard = self
            .entries
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let key = AuthzKey {
            token_hash: token_hash.to_string(),
            app_id,
        };
        guard
            .get(&key)
            .filter(|entry| now < entry.expires_at)
            .cloned()
    }

    pub fn insert(&self, insert: AuthzCacheInsert<'_>) {
        let AuthzCacheInsert {
            token_hash,
            app_id,
            user_id,
            role,
            allowed,
            max_remaining,
            expected_generation,
        } = insert;
        if !self.enabled() {
            return;
        }
        let ttl = match max_remaining {
            Some(remaining) if remaining.is_zero() => return,
            Some(remaining) => self.ttl.min(remaining),
            None => self.ttl,
        };
        if ttl.is_zero() {
            return;
        }
        let now = Instant::now();
        let mut guard = self
            .entries
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if self.generation() != expected_generation {
            return;
        }
        if guard.len() >= MAX_AUTHZ_ENTRIES {
            guard.retain(|_, entry| now < entry.expires_at);
            if guard.len() >= MAX_AUTHZ_ENTRIES {
                guard.clear();
            }
        }
        guard.insert(
            AuthzKey {
                token_hash: token_hash.to_string(),
                app_id,
            },
            CachedAuthz {
                user_id,
                role: role.to_string(),
                allowed,
                expires_at: now + ttl,
            },
        );
    }

    pub fn invalidate_token(&self, token_hash: &str) {
        let mut guard = self
            .entries
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        self.generation.fetch_add(1, Ordering::Release);
        guard.retain(|key, _| key.token_hash != token_hash);
    }

    pub fn invalidate_user(&self, user_id: i64) {
        let mut guard = self
            .entries
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        self.generation.fetch_add(1, Ordering::Release);
        guard.retain(|_, entry| entry.user_id != user_id);
    }

    pub fn invalidate_app(&self, app_id: i64) {
        let mut guard = self
            .entries
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        self.generation.fetch_add(1, Ordering::Release);
        guard.retain(|key, _| key.app_id != app_id);
    }

    pub fn invalidate_pair(&self, user_id: i64, app_id: i64) {
        let mut guard = self
            .entries
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        self.generation.fetch_add(1, Ordering::Release);
        guard.retain(|key, entry| !(entry.user_id == user_id && key.app_id == app_id));
    }
}

/// 进程内去重 `authz_allow` 事件，避免每次放行都执行 `events` 子查询。
pub struct AllowEventTracker {
    window: Duration,
    seen: Mutex<HashMap<(i64, i64), Instant>>,
}

impl Default for AllowEventTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl AllowEventTracker {
    pub fn new() -> Self {
        Self {
            window: Duration::from_secs(ALLOW_EVENT_DEDUP_SECS),
            seen: Mutex::new(HashMap::new()),
        }
    }

    pub fn should_record_daily_allow(&self, user_id: i64, app_id: i64) -> bool {
        let Ok(mut guard) = self.seen.lock() else {
            return true;
        };
        let now = Instant::now();
        if let Some(last) = guard.get(&(user_id, app_id)) {
            if now.duration_since(*last) < self.window {
                return false;
            }
        }
        if guard.len() >= MAX_ALLOW_TRACKER_ENTRIES {
            guard.retain(|_, last| now.duration_since(*last) < self.window);
            if guard.len() >= MAX_ALLOW_TRACKER_ENTRIES {
                guard.clear();
            }
        }
        guard.insert((user_id, app_id), now);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::{AllowEventTracker, AuthzCache, AuthzCacheInsert};
    use std::time::{Duration, Instant};

    #[test]
    fn authz_cache_hits_and_invalidates() {
        let cache = AuthzCache::new(2);
        let generation = cache.generation();
        cache.insert(AuthzCacheInsert {
            token_hash: "tok1",
            app_id: 10,
            user_id: 7,
            role: "user",
            allowed: true,
            max_remaining: None,
            expected_generation: generation,
        });
        let hit = cache.get("tok1", 10).expect("cached");
        assert_eq!(hit.user_id, 7);
        assert!(hit.allowed);

        cache.invalidate_pair(7, 10);
        assert!(cache.get("tok1", 10).is_none());

        let generation = cache.generation();
        cache.insert(AuthzCacheInsert {
            token_hash: "tok1",
            app_id: 10,
            user_id: 7,
            role: "user",
            allowed: true,
            max_remaining: Some(Duration::ZERO),
            expected_generation: generation,
        });
        assert!(cache.get("tok1", 10).is_none());
    }

    #[test]
    fn authz_cache_caps_ttl_and_respects_remaining_grant_time() {
        let cache = AuthzCache::new(60);
        assert_eq!(cache.ttl, Duration::from_secs(5));

        cache.insert(AuthzCacheInsert {
            token_hash: "tok1",
            app_id: 10,
            user_id: 7,
            role: "user",
            allowed: true,
            max_remaining: Some(Duration::from_secs(3)),
            expected_generation: cache.generation(),
        });
        let hit = cache.get("tok1", 10).expect("cached");
        assert!(hit.expires_at <= Instant::now() + Duration::from_secs(3));

        let disabled = AuthzCache::new(0);
        disabled.insert(AuthzCacheInsert {
            token_hash: "tok1",
            app_id: 10,
            user_id: 7,
            role: "user",
            allowed: true,
            max_remaining: None,
            expected_generation: disabled.generation(),
        });
        assert!(disabled.get("tok1", 10).is_none());
    }

    #[test]
    fn authz_cache_rejects_results_started_before_invalidation() {
        let cache = AuthzCache::new(2);
        let generation = cache.generation();
        cache.invalidate_user(7);
        cache.insert(AuthzCacheInsert {
            token_hash: "tok1",
            app_id: 10,
            user_id: 7,
            role: "user",
            allowed: true,
            max_remaining: None,
            expected_generation: generation,
        });
        assert!(cache.get("tok1", 10).is_none());
    }

    #[test]
    fn allow_tracker_deduplicates_within_window() {
        let tracker = AllowEventTracker::new();
        assert!(tracker.should_record_daily_allow(1, 2));
        assert!(!tracker.should_record_daily_allow(1, 2));
        assert!(tracker.should_record_daily_allow(1, 3));
    }
}
