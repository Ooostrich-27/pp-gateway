use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};

use sha2::{Digest, Sha256};

/// 5 分钟内失败 5 次，再锁 5 分钟。
/// 键是小写用户名和 `X-Real-IP` 的哈希，进程内存最多 1024 条，重启清空。
/// 记满且仍在窗口内时，新的键直接拒绝。锁坏了也拒绝。
pub const LOGIN_LOCK_FAILURES: u32 = 5;
pub const LOGIN_LOCK_SECS: u64 = 300;
pub const LOGIN_LOCK_KEYS: usize = 1024;
pub const LOGIN_LOCK_MESSAGE: &str = "登录失败次数过多，请稍后再试";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LockResult {
    Open,
    Locked,
    /// 名单已满，这条失败没有记下来。调用方应直接拒绝，不要再验密码或写登录失败。
    Untracked,
}

struct Slot {
    failures: u32,
    until: Instant,
    locked: bool,
}

pub struct LoginLockout {
    max_failures: u32,
    window: Duration,
    max_keys: usize,
    slots: Mutex<HashMap<String, Slot>>,
}

impl LoginLockout {
    pub fn standard() -> Self {
        Self::with_limits(
            LOGIN_LOCK_FAILURES,
            Duration::from_secs(LOGIN_LOCK_SECS),
            LOGIN_LOCK_KEYS,
        )
    }

    fn with_limits(max_failures: u32, window: Duration, max_keys: usize) -> Self {
        Self {
            max_failures: max_failures.max(1),
            window: if window.is_zero() {
                Duration::from_secs(1)
            } else {
                window
            },
            max_keys: max_keys.max(1),
            slots: Mutex::new(HashMap::new()),
        }
    }

    pub fn is_locked(&self, username: &str, peer: &str) -> bool {
        self.is_locked_at(username, peer, Instant::now())
    }

    pub fn record_failure(&self, username: &str, peer: &str) -> LockResult {
        self.record_failure_at(username, peer, Instant::now())
    }

    pub fn clear(&self, username: &str, peer: &str) {
        self.clear_at(username, peer);
    }

    fn is_locked_at(&self, username: &str, peer: &str, now: Instant) -> bool {
        let Ok(mut slots) = self.slots.lock() else {
            return true;
        };
        gc(&mut slots, now);
        let key = lock_key(username, peer);
        if let Some(slot) = slots.get(&key) {
            return slot.locked;
        }
        slots.len() >= self.max_keys
    }

    fn record_failure_at(&self, username: &str, peer: &str, now: Instant) -> LockResult {
        let Ok(mut slots) = self.slots.lock() else {
            return LockResult::Untracked;
        };
        gc(&mut slots, now);
        let key = lock_key(username, peer);
        if let Some(slot) = slots.get_mut(&key) {
            if now < slot.until && slot.locked {
                return LockResult::Locked;
            }
            if now >= slot.until {
                let (next, result) = open_slot(now, self.window, self.max_failures);
                *slot = next;
                return result;
            }
            slot.failures = slot.failures.saturating_add(1);
            if slot.failures >= self.max_failures {
                slot.locked = true;
                slot.until = now + self.window;
                return LockResult::Locked;
            }
            return LockResult::Open;
        }
        if slots.len() >= self.max_keys {
            return LockResult::Untracked;
        }
        let (slot, result) = open_slot(now, self.window, self.max_failures);
        slots.insert(key, slot);
        result
    }

    fn clear_at(&self, username: &str, peer: &str) {
        if let Ok(mut slots) = self.slots.lock() {
            slots.remove(&lock_key(username, peer));
        }
    }
}

fn open_slot(now: Instant, window: Duration, max_failures: u32) -> (Slot, LockResult) {
    if max_failures <= 1 {
        (
            Slot {
                failures: 1,
                until: now + window,
                locked: true,
            },
            LockResult::Locked,
        )
    } else {
        (
            Slot {
                failures: 1,
                until: now + window,
                locked: false,
            },
            LockResult::Open,
        )
    }
}

fn gc(slots: &mut HashMap<String, Slot>, now: Instant) {
    slots.retain(|_, slot| now < slot.until);
}

fn lock_key(username: &str, peer: &str) -> String {
    let name = username.trim().to_lowercase();
    let material = format!("{name}\n{peer}");
    hex::encode(Sha256::digest(material.as_bytes()))
}

/// 只认产品 Nginx 已经在用的 `X-Real-IP`。不像地址的值并进 `unknown`，不另记一条日志。
pub fn lock_peer(ip: Option<&str>) -> String {
    let Some(ip) = ip.map(str::trim).filter(|value| !value.is_empty()) else {
        return "unknown".to_string();
    };
    if ip.len() > 64
        || !ip
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit() || byte == b'.' || byte == b':')
    {
        return "unknown".to_string();
    }
    ip.to_ascii_lowercase()
}

#[cfg(test)]
mod tests {
    use std::time::{Duration, Instant};

    use super::{
        lock_peer, LockResult, LoginLockout, LOGIN_LOCK_FAILURES, LOGIN_LOCK_KEYS, LOGIN_LOCK_SECS,
    };

    #[test]
    fn caps_stay_small() {
        assert_eq!(LOGIN_LOCK_FAILURES, 5);
        assert_eq!(LOGIN_LOCK_SECS, 300);
        assert_eq!(LOGIN_LOCK_KEYS, 1024);
    }

    #[test]
    fn fifth_failure_locks_that_name_and_peer_only() {
        let lock = LoginLockout::with_limits(5, Duration::from_secs(300), 8);
        let start = Instant::now();
        let peer = "203.0.113.4";
        for _ in 0..4 {
            assert_eq!(
                lock.record_failure_at(" Ada ", peer, start),
                LockResult::Open
            );
        }
        assert!(!lock.is_locked_at("ada", peer, start));
        assert_eq!(
            lock.record_failure_at("ADA", peer, start),
            LockResult::Locked
        );
        assert!(lock.is_locked_at("ada", peer, start + Duration::from_secs(299)));
        assert!(!lock.is_locked_at("ada", "203.0.113.5", start));
        assert!(!lock.is_locked_at("bea", peer, start));
        assert!(!lock.is_locked_at("ada", peer, start + Duration::from_secs(300)));
    }

    #[test]
    fn success_and_window_end_clear_the_count() {
        let lock = LoginLockout::with_limits(5, Duration::from_secs(300), 8);
        let start = Instant::now();
        for _ in 0..4 {
            assert_eq!(
                lock.record_failure_at("ada", "203.0.113.4", start),
                LockResult::Open
            );
        }
        lock.clear_at("ada", "203.0.113.4");
        assert!(!lock.is_locked_at("ada", "203.0.113.4", start));
        let later = start + Duration::from_secs(300);
        assert_eq!(
            lock.record_failure_at("ada", "203.0.113.4", later),
            LockResult::Open
        );
        assert!(!lock.is_locked_at("ada", "203.0.113.4", later));
    }

    #[test]
    fn full_map_refuses_a_new_key() {
        let lock = LoginLockout::with_limits(5, Duration::from_secs(300), 1);
        let start = Instant::now();
        assert_eq!(
            lock.record_failure_at("one", "203.0.113.1", start),
            LockResult::Open
        );
        assert!(lock.is_locked_at("two", "203.0.113.1", start));
        assert!(!lock.is_locked_at("one", "203.0.113.1", start));
        assert_eq!(
            lock.record_failure_at("two", "203.0.113.1", start),
            LockResult::Untracked
        );
    }

    #[test]
    fn peer_is_the_existing_real_ip_header() {
        assert_eq!(lock_peer(Some("203.0.113.4")), "203.0.113.4");
        assert_eq!(lock_peer(Some("2001:DB8::1")), "2001:db8::1");
        assert_eq!(lock_peer(None), "unknown");
        assert_eq!(lock_peer(Some("  ")), "unknown");
        assert_eq!(lock_peer(Some("203.0.113.4, 198.51.100.2")), "unknown");
        assert_eq!(lock_peer(Some(&"a".repeat(65))), "unknown");
    }
}
