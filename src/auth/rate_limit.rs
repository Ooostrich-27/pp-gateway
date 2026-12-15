use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};

const DEFAULT_MAX_KEYS: usize = 8192;
const GC_THRESHOLD: usize = 256;

pub struct RateLimiter {
    max: u32,
    window: Duration,
    max_keys: usize,
    hits: Mutex<HashMap<String, (u32, Instant)>>,
}

impl RateLimiter {
    pub fn new(max: u32, window_secs: u64) -> Self {
        Self::with_max_keys(max, window_secs, DEFAULT_MAX_KEYS)
    }

    pub fn with_max_keys(max: u32, window_secs: u64, max_keys: usize) -> Self {
        Self {
            max: max.max(1),
            window: Duration::from_secs(window_secs.max(1)),
            max_keys: max_keys.max(1),
            hits: Mutex::new(HashMap::new()),
        }
    }

    pub fn allow(&self, key: &str) -> bool {
        let Ok(mut hits) = self.hits.lock() else {
            return false;
        };
        let now = Instant::now();
        if hits.len() >= GC_THRESHOLD {
            hits.retain(|_, (_, started)| now.duration_since(*started) < self.window);
        }
        if let Some(entry) = hits.get_mut(key) {
            if now.duration_since(entry.1) >= self.window {
                *entry = (0, now);
            }
            if entry.0 >= self.max {
                return false;
            }
            entry.0 += 1;
            return true;
        }
        if hits.len() >= self.max_keys {
            hits.retain(|_, (_, started)| now.duration_since(*started) < self.window);
            if hits.len() >= self.max_keys {
                return false;
            }
        }
        hits.insert(key.to_string(), (1, now));
        true
    }

    /// 成功的那一次不计入次数。只减一，不清掉同一键上已经积累的失败。
    pub fn release(&self, key: &str) {
        let Ok(mut hits) = self.hits.lock() else {
            return;
        };
        if let Some(entry) = hits.get_mut(key) {
            entry.0 = entry.0.saturating_sub(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::RateLimiter;

    #[test]
    fn enforces_limit_and_caps_keys() {
        let limiter = RateLimiter::with_max_keys(2, 60, 2);
        assert!(limiter.allow("a"));
        assert!(limiter.allow("a"));
        assert!(!limiter.allow("a"));
        limiter.release("a");
        assert!(limiter.allow("a"));
        assert!(limiter.allow("b"));
        assert!(!limiter.allow("c"));
    }
}
