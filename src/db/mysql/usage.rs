use crate::error::{internal, AppResult};

use super::Db;

impl Db {
    pub async fn touch_usage(
        &self,
        user_id: i64,
        app_id: i64,
        record_allow_event: bool,
    ) -> AppResult<()> {
        sqlx::query(
            "INSERT INTO app_usage (user_id, app_id, first_seen, last_seen, allow_hits) \
             VALUES (?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), 1) \
             ON DUPLICATE KEY UPDATE last_seen = UTC_TIMESTAMP(), allow_hits = allow_hits + 1",
        )
        .bind(user_id)
        .bind(app_id)
        .execute(&self.pool)
        .await
        .map_err(internal)?;
        if !record_allow_event {
            return Ok(());
        }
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
