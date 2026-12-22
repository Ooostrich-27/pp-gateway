use crate::{
    error::{internal, AppResult},
    usage::UsageDelta,
};

use super::{map_sql, Db, LOCAL_OFFSET};

/// 隔这么久没有请求，再来就算新的一次访问。
const VISIT_GAP: &str = "INTERVAL 30 MINUTE";

impl Db {
    /// 把一段时间内攒下的放行合成一次写入。用户或原型已经不在时返回 `NotFound`。
    pub async fn add_usage(&self, delta: &UsageDelta) -> AppResult<()> {
        // MySQL 从左到右赋值，后面的表达式看到的是新值。last_seen 必须放在最后。
        let sql = format!(
            "INSERT INTO app_usage \
             (user_id, app_id, first_seen, last_seen, allow_hits, visits, active_days) \
             VALUES (?, ?, FROM_UNIXTIME(?), FROM_UNIXTIME(?), ?, 1, 1) \
             ON DUPLICATE KEY UPDATE \
                 visits = visits + IF(VALUES(first_seen) > last_seen + {VISIT_GAP}, 1, 0), \
                 active_days = active_days \
                     + IF(DATE(VALUES(last_seen) + {LOCAL_OFFSET}) > DATE(last_seen + {LOCAL_OFFSET}), 1, 0), \
                 allow_hits = allow_hits + VALUES(allow_hits), \
                 last_seen = GREATEST(last_seen, VALUES(last_seen))"
        );
        sqlx::query(&sql)
            .bind(delta.user_id)
            .bind(delta.app_id)
            .bind(delta.first_at)
            .bind(delta.last_at)
            .bind(delta.hits)
            .execute(&self.pool)
            .await
            .map_err(|error| map_sql(error, "试用记录已存在", "找不到这个用户或原型"))?;
        Ok(())
    }

    /// 每个用户每个原型大约每天一条 `authz_allow`。
    pub async fn log_daily_allow(&self, user_id: i64, app_id: i64) -> AppResult<()> {
        sqlx::query(
            "INSERT INTO events (actor_id, app_id, action, created_at) \
             SELECT ?, ?, 'authz_allow', UTC_TIMESTAMP() FROM DUAL \
             WHERE NOT EXISTS ( \
                 SELECT 1 FROM events \
                 WHERE actor_id = ? AND app_id = ? AND action = 'authz_allow' \
                   AND created_at >= UTC_TIMESTAMP() - INTERVAL 1 DAY \
             )",
        )
        .bind(user_id)
        .bind(app_id)
        .bind(user_id)
        .bind(app_id)
        .execute(&self.pool)
        .await
        .map_err(internal)?;
        Ok(())
    }
}
