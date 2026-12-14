use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};

pub struct RateLimiter {
    max: u32,
    window: Duration,
    hits: Mutex<HashMap<String, (u32, Instant)>>,
}

impl RateLimiter {
    pub fn new(max: u32, window_secs: u64) -> Self {
        Self {
            max: max.max(1),
            window: Duration::from_secs(window_secs.max(1)),
            hits: Mutex::new(HashMap::new()),
        }
    }

    pub fn allow(&self, key: &str) -> bool {
        let Ok(mut hits) = self.hits.lock() else {
            return false;
        };
        let now = Instant::now();
        hits.retain(|_, (_, started)| now.duration_since(*started) < self.window);
        let entry = hits.entry(key.to_string()).or_insert((0, now));
        if now.duration_since(entry.1) >= self.window {
            *entry = (0, now);
        }
        if entry.0 >= self.max {
            return false;
        }
        entry.0 += 1;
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
