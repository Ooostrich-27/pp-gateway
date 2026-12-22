//! 放行先记在内存里，隔几秒合并成一次写入。试用请求不等数据库，也不占连接池。
//! 进程被强杀时，最多丢掉还没写下的几秒。正常退出会先写完。

use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard},
};

/// 一个用户在一个原型上，还没写进库的放行。时间是 Unix 秒。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UsageDelta {
    pub user_id: i64,
    pub app_id: i64,
    pub hits: i64,
    pub first_at: i64,
    pub last_at: i64,
    /// 今天还没有为这一对写过 `authz_allow`。
    pub allow_event: bool,
}

#[derive(Default)]
pub struct UsageBuffer {
    pending: Mutex<HashMap<(i64, i64), UsageDelta>>,
}

impl UsageBuffer {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn record(&self, user_id: i64, app_id: i64, allow_event: bool, now: i64) {
        self.merge(UsageDelta {
            user_id,
            app_id,
            hits: 1,
            first_at: now,
            last_at: now,
            allow_event,
        });
    }

    /// 并回一段记录。写库失败时用它放回去，和期间新来的合在一起。
    pub fn merge(&self, delta: UsageDelta) {
        let mut pending = self.lock();
        let Some(entry) = pending.get_mut(&(delta.user_id, delta.app_id)) else {
            pending.insert((delta.user_id, delta.app_id), delta);
            return;
        };
        entry.hits = entry.hits.saturating_add(delta.hits);
        entry.first_at = entry.first_at.min(delta.first_at);
        entry.last_at = entry.last_at.max(delta.last_at);
        entry.allow_event |= delta.allow_event;
    }

    pub fn drain(&self) -> Vec<UsageDelta> {
        self.lock().drain().map(|(_, delta)| delta).collect()
    }

    fn lock(&self) -> MutexGuard<'_, HashMap<(i64, i64), UsageDelta>> {
        self.pending
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

#[cfg(test)]
mod tests {
    use super::{UsageBuffer, UsageDelta};

    #[test]
    fn hits_on_the_same_pair_become_one_write() {
        let buffer = UsageBuffer::new();
        buffer.record(7, 3, true, 100);
        buffer.record(7, 3, false, 104);
        buffer.record(7, 4, true, 101);
        let mut drained = buffer.drain();
        drained.sort_by_key(|delta| delta.app_id);
        assert_eq!(
            drained,
            vec![
                UsageDelta {
                    user_id: 7,
                    app_id: 3,
                    hits: 2,
                    first_at: 100,
                    last_at: 104,
                    allow_event: true,
                },
                UsageDelta {
                    user_id: 7,
                    app_id: 4,
                    hits: 1,
                    first_at: 101,
                    last_at: 101,
                    allow_event: true,
                },
            ]
        );
        assert!(buffer.drain().is_empty());
    }

    #[test]
    fn a_failed_write_merges_with_newer_hits() {
        let buffer = UsageBuffer::new();
        buffer.record(7, 3, true, 100);
        let failed = buffer.drain().remove(0);
        buffer.record(7, 3, false, 110);
        buffer.merge(failed);
        let merged = buffer.drain().remove(0);
        assert_eq!(merged.hits, 2);
        assert_eq!((merged.first_at, merged.last_at), (100, 110));
        assert!(merged.allow_event);
    }
}
