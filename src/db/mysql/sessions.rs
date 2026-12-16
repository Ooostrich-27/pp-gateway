use crate::{
    domain::{SessionAccess, UserView},
    error::{internal, ApiError, AppResult},
};

use super::Db;

pub struct SessionInsert {
    pub created: bool,
    /// 同一事务里删掉的过期会话哈希。事务回滚时这里是空的。
    pub expired: Vec<String>,
}

impl Db {
    /// 只有用户仍启用，且密码哈希仍是刚验证的那一份时才写入会话。
    /// 同时删掉最多 100 条已经过期的会话。
    pub async fn insert_session(
        &self,
        user_id: i64,
        token_hash: &str,
        ttl_secs: u64,
        password_hash: &str,
    ) -> AppResult<SessionInsert> {
        let ttl = i64::try_from(ttl_secs).map_err(internal)?;
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let expired: Vec<String> = sqlx::query_scalar(
            "SELECT token_hash FROM sessions WHERE expires_at <= UTC_TIMESTAMP() LIMIT 100",
        )
        .fetch_all(&mut *tx)
        .await
        .map_err(internal)?;
        delete_token_hashes(&mut tx, &expired).await?;
        let inserted = sqlx::query(
            "INSERT INTO sessions (user_id, token_hash, expires_at) \
             SELECT id, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND) \
             FROM users \
             WHERE id = ? AND active = 1 AND password_hash = ?",
        )
        .bind(token_hash)
        .bind(ttl)
        .bind(user_id)
        .bind(password_hash)
        .execute(&mut *tx)
        .await
        .map_err(internal)?
        .rows_affected();
        if inserted == 0 {
            return Ok(SessionInsert {
                created: false,
                expired: Vec::new(),
            });
        }
        tx.commit().await.map_err(internal)?;
        Ok(SessionInsert {
            created: true,
            expired,
        })
    }

    pub async fn live_session(&self, token_hash: &str) -> AppResult<bool> {
        let found: i64 = sqlx::query_scalar(
            "SELECT CAST(COUNT(*) AS SIGNED) FROM sessions \
             WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP()",
        )
        .bind(token_hash)
        .fetch_one(&self.pool)
        .await
        .map_err(internal)?;
        Ok(found > 0)
    }

    pub async fn list_live_session_hashes(&self) -> AppResult<Vec<String>> {
        sqlx::query_scalar("SELECT token_hash FROM sessions WHERE expires_at > UTC_TIMESTAMP()")
            .fetch_all(&self.pool)
            .await
            .map_err(internal)
    }

    pub async fn user_by_session(&self, token_hash: &str) -> AppResult<Option<UserView>> {
        let sql = format!(
            "SELECT {columns} \
             FROM sessions s \
             JOIN users u ON u.id = s.user_id \
             WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() AND u.active = 1",
            columns = view_columns_qualified(),
        );
        sqlx::query_as::<_, UserView>(&sql)
            .bind(token_hash)
            .fetch_optional(&self.pool)
            .await
            .map_err(internal)
    }

    pub async fn access_by_session(
        &self,
        token_hash: &str,
        app_id: i64,
    ) -> AppResult<Option<SessionAccess>> {
        let open = super::grant_still_open("g");
        let sql = format!(
            "SELECT CAST(u.id AS SIGNED) AS id, u.username, u.role, \
                    CAST(g.user_id IS NOT NULL AS SIGNED) AS has_grant, \
                    DATE_FORMAT(g.expires_at, '%Y-%m-%d %H:%i:%s') AS expires_at, \
                    CAST((g.user_id IS NOT NULL AND {open}) AS SIGNED) AS open_grant \
             FROM sessions s \
             JOIN users u ON u.id = s.user_id \
             LEFT JOIN user_app_grants g ON g.user_id = u.id AND g.app_id = ? \
             WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() AND u.active = 1"
        );
        sqlx::query_as::<_, SessionAccess>(&sql)
            .bind(app_id)
            .bind(token_hash)
            .fetch_optional(&self.pool)
            .await
            .map_err(internal)
    }

    pub async fn delete_session(&self, token_hash: &str) -> AppResult<()> {
        sqlx::query("DELETE FROM sessions WHERE token_hash = ?")
            .bind(token_hash)
            .execute(&self.pool)
            .await
            .map_err(internal)?;
        Ok(())
    }

    pub async fn delete_user_sessions(&self, user_id: i64) -> AppResult<Vec<String>> {
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let hashes: Vec<String> =
            sqlx::query_scalar("SELECT token_hash FROM sessions WHERE user_id = ?")
                .bind(user_id)
                .fetch_all(&mut *tx)
                .await
                .map_err(internal)?;
        let deleted = sqlx::query("DELETE FROM sessions WHERE user_id = ?")
            .bind(user_id)
            .execute(&mut *tx)
            .await
            .map_err(internal)?
            .rows_affected();
        if deleted == 0 {
            let exists: Option<i64> =
                sqlx::query_scalar("SELECT CAST(id AS SIGNED) FROM users WHERE id = ?")
                    .bind(user_id)
                    .fetch_optional(&mut *tx)
                    .await
                    .map_err(internal)?;
            if exists.is_none() {
                return Err(ApiError::NotFound("用户不存在".to_string()));
            }
        }
        tx.commit().await.map_err(internal)?;
        Ok(hashes)
    }
}

async fn delete_token_hashes(
    tx: &mut sqlx::Transaction<'_, sqlx::MySql>,
    hashes: &[String],
) -> AppResult<()> {
    if hashes.is_empty() {
        return Ok(());
    }
    let mut sql = String::from("DELETE FROM sessions WHERE token_hash IN (");
    for index in 0..hashes.len() {
        if index > 0 {
            sql.push(',');
        }
        sql.push('?');
    }
    sql.push(')');
    let mut query = sqlx::query(&sql);
    for hash in hashes {
        query = query.bind(hash);
    }
    query.execute(&mut **tx).await.map_err(internal)?;
    Ok(())
}

fn view_columns_qualified() -> &'static str {
    "CAST(u.id AS SIGNED) AS id, u.username, u.company, u.title, \
     u.department, u.industry, u.bio, u.company_size, u.use_case, u.referral_source, \
     u.email, u.phone, u.role, u.active, \
     CAST(UNIX_TIMESTAMP(u.created_at) AS SIGNED) AS created_at"
}
