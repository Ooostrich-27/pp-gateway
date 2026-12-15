use crate::{
    domain::{utc_datetime_to_unix, AppView, GrantView},
    error::{internal, ApiError, AppResult},
};

use super::{inserted_id, map_sql, Db};

/// 未提交的 apps 插入。`gw_app_<id>` 要用这个 id，所以先插入再生成配置。
/// 只有 `commit` 留下这一行。失败要 `rollback`；丢掉这个值时驱动也会回滚，但错误会被吞掉。
#[must_use = "Nginx 接受后 commit，否则 rollback"]
pub struct PendingApp {
    tx: sqlx::Transaction<'static, sqlx::MySql>,
    id: i64,
}

impl PendingApp {
    pub fn id(&self) -> i64 {
        self.id
    }

    pub async fn commit(self) -> AppResult<()> {
        self.tx.commit().await.map_err(internal)
    }

    /// 回滚未提交的插入。回滚自己失败时，两条错误都留下。
    pub async fn rollback_keeping(self, primary: ApiError) -> ApiError {
        fail_open(self.tx, primary).await
    }
}

async fn fail_open(tx: sqlx::Transaction<'static, sqlx::MySql>, primary: ApiError) -> ApiError {
    match tx.rollback().await {
        Ok(()) => primary,
        Err(error) => {
            tracing::error!(%error, "app insert rollback");
            ApiError::Internal(format!("{}；无法回滚", primary.message()))
        }
    }
}

impl Db {
    pub async fn list_apps(&self) -> AppResult<Vec<AppView>> {
        sqlx::query_as::<_, AppView>(
            "SELECT CAST(id AS SIGNED) AS id, slug, name, path_prefix, \
                    upstream_host, CAST(upstream_port AS SIGNED) AS upstream_port \
             FROM apps ORDER BY id ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(internal)
    }

    /// 插入留在事务里。调用方在 Nginx 接受配置之后 `commit`，否则 `rollback`。
    #[allow(clippy::too_many_arguments)]
    pub async fn begin_create_app(
        &self,
        actor_id: i64,
        slug: &str,
        name: &str,
        path_prefix: &str,
        upstream_host: &str,
        upstream_port: i64,
        ip: Option<&str>,
    ) -> AppResult<PendingApp> {
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let inserted = sqlx::query(
            "INSERT INTO apps (slug, name, path_prefix, upstream_host, upstream_port) \
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(slug)
        .bind(name)
        .bind(path_prefix)
        .bind(upstream_host)
        .bind(upstream_port)
        .execute(&mut *tx)
        .await;
        let result = match inserted {
            Ok(result) => result,
            Err(error) => {
                let mapped = map_sql(error, "slug 或路径前缀已存在", "无法登记试用应用");
                return Err(fail_open(tx, mapped).await);
            }
        };
        let id = match inserted_id(result) {
            Ok(id) => id,
            Err(error) => return Err(fail_open(tx, error).await),
        };
        if let Err(error) = Db::write_event(
            &mut *tx,
            Some(actor_id),
            None,
            Some(id),
            "create_app",
            Some(slug),
            ip,
        )
        .await
        {
            return Err(fail_open(tx, error).await);
        }
        Ok(PendingApp { tx, id })
    }

    /// 删除试用路径和它的授权，并解开旧事件上的外键。宿主 Nginx 的 location 不动。
    pub async fn delete_app(&self, actor_id: i64, id: i64, ip: Option<&str>) -> AppResult<String> {
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let slug: Option<String> = sqlx::query_scalar("SELECT slug FROM apps WHERE id = ?")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(internal)?;
        let Some(slug) = slug else {
            return Err(fail_open(tx, ApiError::NotFound("试用应用不存在".to_string())).await);
        };
        sqlx::query("DELETE FROM user_app_grants WHERE app_id = ?")
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(internal)?;
        sqlx::query("DELETE FROM app_usage WHERE app_id = ?")
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(internal)?;
        sqlx::query("UPDATE notes SET app_id = NULL WHERE app_id = ?")
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(internal)?;
        sqlx::query("UPDATE events SET app_id = NULL WHERE app_id = ?")
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(internal)?;
        sqlx::query("DELETE FROM apps WHERE id = ?")
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(internal)?;
        Db::write_event(
            &mut *tx,
            Some(actor_id),
            None,
            None,
            "delete_app",
            Some(&slug),
            ip,
        )
        .await?;
        tx.commit().await.map_err(internal)?;
        Ok(slug)
    }

    pub async fn app_exists(&self, id: i64) -> AppResult<bool> {
        let found: Option<i64> =
            sqlx::query_scalar("SELECT CAST(id AS SIGNED) FROM apps WHERE id = ?")
                .bind(id)
                .fetch_optional(&self.pool)
                .await
                .map_err(internal)?;
        Ok(found.is_some())
    }

    /// `expires_at` 是 UTC 的 `YYYY-MM-DD HH:MM:SS`，None 表示不过期。再授予会改这个时间。
    pub async fn grant(
        &self,
        user_id: i64,
        app_id: i64,
        expires_at: Option<&str>,
    ) -> AppResult<()> {
        sqlx::query(
            "INSERT INTO user_app_grants (user_id, app_id, expires_at) VALUES (?, ?, ?) \
             ON DUPLICATE KEY UPDATE expires_at = VALUES(expires_at)",
        )
        .bind(user_id)
        .bind(app_id)
        .bind(expires_at)
        .execute(&self.pool)
        .await
        .map_err(|error| map_sql(error, "授权已存在", "用户或试用应用不存在"))?;
        Ok(())
    }

    pub async fn revoke_grant(&self, user_id: i64, app_id: i64) -> AppResult<()> {
        sqlx::query("DELETE FROM user_app_grants WHERE user_id = ? AND app_id = ?")
            .bind(user_id)
            .bind(app_id)
            .execute(&self.pool)
            .await
            .map_err(internal)?;
        Ok(())
    }

    pub async fn replace_grants(&self, user_id: i64, app_ids: &[i64]) -> AppResult<()> {
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let exists: Option<i64> =
            sqlx::query_scalar("SELECT CAST(id AS SIGNED) FROM users WHERE id = ?")
                .bind(user_id)
                .fetch_optional(&mut *tx)
                .await
                .map_err(internal)?;
        if exists.is_none() {
            return Err(crate::error::ApiError::NotFound("用户不存在".to_string()));
        }
        if !app_ids.is_empty() {
            let placeholders = vec!["?"; app_ids.len()].join(",");
            let check_sql = format!(
                "SELECT CAST(COUNT(DISTINCT id) AS SIGNED) FROM apps WHERE id IN ({placeholders})"
            );
            let mut check_query = sqlx::query_scalar::<_, i64>(&check_sql);
            for app_id in app_ids {
                check_query = check_query.bind(app_id);
            }
            let found = check_query.fetch_one(&mut *tx).await.map_err(internal)?;
            if usize::try_from(found).unwrap_or(0) != app_ids.len() {
                return Err(crate::error::ApiError::NotFound(
                    "试用应用不存在".to_string(),
                ));
            }
        }
        sqlx::query("DELETE FROM user_app_grants WHERE user_id = ?")
            .bind(user_id)
            .execute(&mut *tx)
            .await
            .map_err(internal)?;
        if !app_ids.is_empty() {
            let values = vec!["(?, ?, NULL)"; app_ids.len()].join(",");
            let insert_sql = format!(
                "INSERT INTO user_app_grants (user_id, app_id, expires_at) VALUES {values}"
            );
            let mut insert_query = sqlx::query(&insert_sql);
            for app_id in app_ids {
                insert_query = insert_query.bind(user_id).bind(app_id);
            }
            insert_query.execute(&mut *tx).await.map_err(internal)?;
        }
        tx.commit().await.map_err(internal)?;
        Ok(())
    }

    pub async fn grants_for_user(&self, user_id: i64) -> AppResult<Vec<i64>> {
        let sql = format!(
            "SELECT CAST(app_id AS SIGNED) FROM user_app_grants \
             WHERE user_id = ? AND {}",
            super::GRANT_STILL_OPEN
        );
        sqlx::query_scalar(&sql)
            .bind(user_id)
            .fetch_all(&self.pool)
            .await
            .map_err(internal)
    }

    pub async fn list_grants(&self) -> AppResult<Vec<GrantView>> {
        let rows = sqlx::query_as::<_, GrantRow>(
            "SELECT CAST(user_id AS SIGNED) AS user_id, CAST(app_id AS SIGNED) AS app_id, \
                    DATE_FORMAT(expires_at, '%Y-%m-%d %H:%i:%s') AS expires_at \
             FROM user_app_grants ORDER BY user_id ASC, app_id ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(internal)?;
        rows.into_iter().map(grant_view).collect()
    }
}

#[derive(Debug, sqlx::FromRow)]
struct GrantRow {
    user_id: i64,
    app_id: i64,
    expires_at: Option<String>,
}

fn grant_view(row: GrantRow) -> AppResult<GrantView> {
    let expires_at = match row.expires_at {
        None => None,
        Some(text) => Some(
            utc_datetime_to_unix(&text)
                .ok_or_else(|| ApiError::Internal("授权到期时间无法读取".to_string()))?,
        ),
    };
    Ok(GrantView {
        user_id: row.user_id,
        app_id: row.app_id,
        expires_at,
    })
}
