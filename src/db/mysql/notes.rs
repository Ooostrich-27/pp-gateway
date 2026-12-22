use serde::Serialize;
use sqlx::FromRow;

use crate::error::{internal, ApiError, AppResult};

use super::Db;

#[derive(Debug, Serialize, FromRow)]
pub struct NoteView {
    pub id: i64,
    pub content: String,
    pub app_id: Option<i64>,
    pub category: String,
    pub created_at: i64,
}

impl Db {
    pub async fn list_notes(&self, user_id: i64) -> AppResult<Vec<NoteView>> {
        sqlx::query_as::<_, NoteView>(
            "SELECT CAST(id AS SIGNED) AS id, content, \
                    CAST(app_id AS SIGNED) AS app_id, category, \
                    CAST(UNIX_TIMESTAMP(created_at) AS SIGNED) AS created_at \
             FROM notes WHERE user_id = ? ORDER BY id DESC LIMIT 100",
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await
        .map_err(internal)
    }

    pub async fn create_note(
        &self,
        user_id: i64,
        content: &str,
        app_id: Option<i64>,
        category: &str,
    ) -> AppResult<NoteView> {
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let locked: Option<i64> =
            sqlx::query_scalar("SELECT CAST(id AS SIGNED) FROM users WHERE id = ? FOR UPDATE")
                .bind(user_id)
                .fetch_optional(&mut *tx)
                .await
                .map_err(internal)?;
        if locked.is_none() {
            return Err(ApiError::NotFound("用户不存在".to_string()));
        }
        let count: i64 =
            sqlx::query_scalar("SELECT CAST(COUNT(*) AS SIGNED) FROM notes WHERE user_id = ?")
                .bind(user_id)
                .fetch_one(&mut *tx)
                .await
                .map_err(internal)?;
        if count >= 100 {
            return Err(ApiError::BadRequest("每个人最多写 100 条留言".to_string()));
        }
        let result = sqlx::query(
            "INSERT INTO notes (user_id, content, app_id, category) VALUES (?, ?, ?, ?)",
        )
        .bind(user_id)
        .bind(content)
        .bind(app_id)
        .bind(category)
        .execute(&mut *tx)
        .await
        .map_err(internal)?;
        let id = super::inserted_id(result)?;
        let note = sqlx::query_as::<_, NoteView>(
            "SELECT CAST(id AS SIGNED) AS id, content, \
                    CAST(app_id AS SIGNED) AS app_id, category, \
                    CAST(UNIX_TIMESTAMP(created_at) AS SIGNED) AS created_at \
             FROM notes WHERE id = ? AND user_id = ?",
        )
        .bind(id)
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(internal)?
        .ok_or_else(|| ApiError::Internal("写入后无法读取留言".to_string()))?;
        tx.commit().await.map_err(internal)?;
        Ok(note)
    }

    pub async fn delete_note(&self, user_id: i64, id: i64) -> AppResult<()> {
        let deleted = sqlx::query("DELETE FROM notes WHERE id = ? AND user_id = ?")
            .bind(id)
            .bind(user_id)
            .execute(&self.pool)
            .await
            .map_err(internal)?
            .rows_affected();
        if deleted != 1 {
            return Err(ApiError::NotFound("找不到这条留言".to_string()));
        }
        Ok(())
    }
}
