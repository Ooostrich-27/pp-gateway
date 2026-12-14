use std::{collections::HashSet, sync::RwLock};

/// 本进程签发过的会话哈希。
///
/// 不在名单里的 cookie 不查库，直接 401。
/// 在名单里仍以数据库为准。库里的会话已经没了，就把哈希从名单去掉，仍然 401。
#[derive(Debug)]
pub struct SessionHashes {
    hashes: RwLock<HashSet<String>>,
}

impl SessionHashes {
    pub fn from_list(hashes: impl IntoIterator<Item = String>) -> Self {
        Self {
            hashes: RwLock::new(hashes.into_iter().collect()),
        }
    }

    pub fn contains(&self, hash: &str) -> bool {
        self.hashes
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .contains(hash)
    }

    pub fn insert(&self, hash: &str) {
        let _ = self
            .hashes
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .insert(hash.to_string());
    }

    pub fn remove(&self, hash: &str) {
        let _ = self
            .hashes
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(hash);
    }

    pub fn remove_many(&self, hashes: &[String]) {
        if hashes.is_empty() {
            return;
        }
        let mut guard = self
            .hashes
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        for hash in hashes {
            let _ = guard.remove(hash);
        }
    }
}
