use serde::Serialize;
use sqlx::FromRow;

use crate::error::{internal, AppResult};

use super::Db;

#[derive(Debug, Serialize, FromRow)]
struct EventRow {
    pub id: i64,
    pub actor_id: Option<i64>,
    pub target_user_id: Option<i64>,
    pub app_id: Option<i64>,
    pub action: String,
    pub detail: Option<String>,
    pub ip: Option<String>,
    pub created_at: i64,
}

impl Db {
    pub async fn log_event(
        &self,
        actor_id: Option<i64>,
        target_user_id: Option<i64>,
        app_id: Option<i64>,
        action: &str,
        detail: Option<&str>,
        ip: Option<&str>,
    ) -> AppResult<()> {
        Self::write_event(
            &self.pool,
            actor_id,
            target_user_id,
            app_id,
            action,
            detail,
            ip,
        )
        .await
    }

    pub(crate) async fn write_event<'c, E>(
        executor: E,
        actor_id: Option<i64>,
        target_user_id: Option<i64>,
        app_id: Option<i64>,
        action: &str,
        detail: Option<&str>,
        ip: Option<&str>,
    ) -> AppResult<()>
    where
        E: sqlx::Executor<'c, Database = sqlx::MySql>,
    {
        let detail = detail.map(|value| clip(value, 512));
        let ip = ip.map(|value| clip(value, 45));
        sqlx::query(
            "INSERT INTO events (actor_id, target_user_id, app_id, action, detail, ip) \
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(actor_id)
        .bind(target_user_id)
        .bind(app_id)
        .bind(action)
        .bind(detail)
        .bind(ip)
        .execute(executor)
        .await
        .map_err(internal)?;
        Ok(())
    }

    /// 删掉超过 7 天的失败登录、无权访问和注册失败。最近的管理操作留下。
    pub async fn prune_login_failures(&self) -> AppResult<()> {
        self.delete_older(
            Some("action IN ('login_failure', 'authz_deny', 'register_failure')"),
            10,
        )
        .await?;
        Ok(())
    }

    /// 分批删掉所有超过 7 天的事件，并返回删掉的行数。
    pub async fn prune_old_events(&self) -> AppResult<u64> {
        self.delete_older(None, 50).await
    }

    async fn delete_older(&self, action_sql: Option<&str>, batches: u32) -> AppResult<u64> {
        let sql = match action_sql {
            Some(filter) => format!(
                "DELETE FROM events WHERE {filter} \
                 AND created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY) LIMIT 100"
            ),
            None => "DELETE FROM events \
                     WHERE created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY) \
                     LIMIT 100"
                .to_string(),
        };
        let mut total = 0u64;
        for _ in 0..batches {
            let deleted = sqlx::query(&sql)
                .execute(&self.pool)
                .await
                .map_err(internal)?
                .rows_affected();
            total += deleted;
            if deleted < 100 {
                break;
            }
        }
        Ok(total)
    }

    pub async fn list_events(
        &self,
        page: u32,
        limit: u32,
        actor_id: Option<i64>,
        target_user_id: Option<i64>,
        action: Option<&str>,
    ) -> AppResult<(Vec<serde_json::Value>, u64)> {
        let page = page.max(1);
        let limit = limit.clamp(1, 100);
        let offset = u64::from(page - 1) * u64::from(limit);
        let mut filters = String::new();
        if actor_id.is_some() {
            filters.push_str(" AND actor_id = ?");
        }
        if target_user_id.is_some() {
            filters.push_str(" AND target_user_id = ?");
        }
        if action.is_some() {
            filters.push_str(" AND action = ?");
        }
        let count_sql = format!("SELECT CAST(COUNT(*) AS UNSIGNED) FROM events WHERE 1=1{filters}");
        let mut count_query = sqlx::query_scalar::<_, u64>(&count_sql);
        if let Some(actor_id) = actor_id {
            count_query = count_query.bind(actor_id);
        }
        if let Some(target_user_id) = target_user_id {
            count_query = count_query.bind(target_user_id);
        }
        if let Some(action) = action {
            count_query = count_query.bind(action);
        }
        let total = count_query.fetch_one(&self.pool).await.map_err(internal)?;

        let list_sql = format!(
            "SELECT CAST(id AS SIGNED) AS id, \
                    CAST(actor_id AS SIGNED) AS actor_id, \
                    CAST(target_user_id AS SIGNED) AS target_user_id, \
                    CAST(app_id AS SIGNED) AS app_id, \
                    action, detail, ip, \
                    CAST(UNIX_TIMESTAMP(created_at) AS SIGNED) AS created_at \
             FROM events WHERE 1=1{filters} ORDER BY id DESC LIMIT ? OFFSET ?"
        );
        let mut list_query = sqlx::query_as::<_, EventRow>(&list_sql);
        if let Some(actor_id) = actor_id {
            list_query = list_query.bind(actor_id);
        }
        if let Some(target_user_id) = target_user_id {
            list_query = list_query.bind(target_user_id);
        }
        if let Some(action) = action {
            list_query = list_query.bind(action);
        }
        let rows = list_query
            .bind(i64::from(limit))
            .bind(i64::try_from(offset).unwrap_or(i64::MAX))
            .fetch_all(&self.pool)
            .await
            .map_err(internal)?;
        let events = rows
            .into_iter()
            .map(serde_json::to_value)
            .collect::<Result<Vec<_>, _>>()
            .map_err(internal)?;
        Ok((events, total))
    }
}

fn clip(value: &str, max_chars: usize) -> String {
    if value.chars().count() <= max_chars {
        value.to_string()
    } else {
        value.chars().take(max_chars).collect()
    }
}
