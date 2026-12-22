use crate::{
    domain::{check_profile, Profile, ProfileBody, UserRow, UserView},
    error::{internal, ApiError, AppResult},
};

use super::{inserted_id, map_sql, Db, USER_COLUMNS, USER_VIEW_COLUMNS};

impl Db {
    pub async fn bootstrap_admin(
        &self,
        username: &str,
        password_hash: &str,
        profile: &Profile,
        force: bool,
    ) -> AppResult<()> {
        let existing = self.user_by_username(username).await?;
        if existing.is_some() && !force {
            return Err(ApiError::Conflict(
                "用户已存在；重置请加 --force".to_string(),
            ));
        }
        let mut tx = self.pool.begin().await.map_err(cli_db)?;
        if let Some(user) = existing {
            if user.role != "admin" {
                return Err(ApiError::Forbidden(
                    "只能重置已经是管理员的账号".to_string(),
                ));
            }
            sqlx::query(
                "UPDATE users SET password_hash = ?, active = 1, company = ?, title = ?, \
                 department = ?, industry = ?, bio = ?, email = ?, phone = ? WHERE id = ?",
            )
            .bind(password_hash)
            .bind(&profile.company)
            .bind(&profile.title)
            .bind(&profile.department)
            .bind(&profile.industry)
            .bind(&profile.bio)
            .bind(&profile.email)
            .bind(&profile.phone)
            .bind(user.id)
            .execute(&mut *tx)
            .await
            .map_err(cli_db)?;
            sqlx::query("DELETE FROM sessions WHERE user_id = ?")
                .bind(user.id)
                .execute(&mut *tx)
                .await
                .map_err(cli_db)?;
            tx.commit().await.map_err(cli_db)?;
            return Ok(());
        }
        sqlx::query(
            "INSERT INTO users \
             (username, company, title, department, industry, bio, email, phone, role, active, \
              password_hash) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'admin', 1, ?)",
        )
        .bind(username)
        .bind(&profile.company)
        .bind(&profile.title)
        .bind(&profile.department)
        .bind(&profile.industry)
        .bind(&profile.bio)
        .bind(&profile.email)
        .bind(&profile.phone)
        .bind(password_hash)
        .execute(&mut *tx)
        .await
        .map_err(|error| {
            if error
                .as_database_error()
                .is_some_and(|db| db.is_unique_violation())
            {
                ApiError::Conflict("用户名已被占用".to_string())
            } else {
                cli_db(error)
            }
        })?;
        tx.commit().await.map_err(cli_db)?;
        Ok(())
    }

    pub async fn user_by_username(&self, username: &str) -> AppResult<Option<UserRow>> {
        let sql = format!("SELECT {USER_COLUMNS} FROM users WHERE username = ?");
        sqlx::query_as::<_, UserRow>(&sql)
            .bind(username)
            .fetch_optional(&self.pool)
            .await
            .map_err(internal)
    }

    pub async fn user_by_id(&self, id: i64) -> AppResult<Option<UserView>> {
        let sql = format!("SELECT {USER_VIEW_COLUMNS} FROM users WHERE id = ?");
        sqlx::query_as::<_, UserView>(&sql)
            .bind(id)
            .fetch_optional(&self.pool)
            .await
            .map_err(internal)
    }

    pub async fn user_exists(&self, id: i64) -> AppResult<bool> {
        let found: Option<i64> =
            sqlx::query_scalar("SELECT CAST(id AS SIGNED) FROM users WHERE id = ?")
                .bind(id)
                .fetch_optional(&self.pool)
                .await
                .map_err(internal)?;
        Ok(found.is_some())
    }

    pub async fn list_users(
        &self,
        page: u32,
        limit: u32,
        search: Option<&str>,
    ) -> AppResult<(Vec<UserView>, u64)> {
        let page = page.max(1);
        let limit = limit.clamp(1, 500);
        let offset = u64::from(page - 1) * u64::from(limit);
        let pattern = search
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(|value| format!("%{}%", escape_like(value)));
        let where_sql = if pattern.is_some() {
            " WHERE (username LIKE ? ESCAPE '!' OR company LIKE ? ESCAPE '!' \
                    OR industry LIKE ? ESCAPE '!' OR title LIKE ? ESCAPE '!')"
        } else {
            ""
        };
        let count_sql = format!("SELECT CAST(COUNT(*) AS UNSIGNED) FROM users{where_sql}");
        let mut count_query = sqlx::query_scalar::<_, u64>(&count_sql);
        if let Some(ref pat) = pattern {
            count_query = count_query.bind(pat).bind(pat).bind(pat).bind(pat);
        }
        let total = count_query.fetch_one(&self.pool).await.map_err(internal)?;

        let list_sql = format!(
            "SELECT {USER_VIEW_COLUMNS} FROM users{where_sql} ORDER BY id ASC LIMIT ? OFFSET ?"
        );
        let mut list_query = sqlx::query_as::<_, UserView>(&list_sql);
        if let Some(ref pat) = pattern {
            list_query = list_query.bind(pat).bind(pat).bind(pat).bind(pat);
        }
        let users = list_query
            .bind(i64::from(limit))
            .bind(i64::try_from(offset).unwrap_or(i64::MAX))
            .fetch_all(&self.pool)
            .await
            .map_err(internal)?;
        Ok((users, total))
    }

    pub async fn username_reserved(&self, username: &str) -> AppResult<bool> {
        let listed: Option<i64> = sqlx::query_scalar(
            "SELECT 1 WHERE (? COLLATE utf8mb4_unicode_ci) IN ('admin', 'root', 'system')",
        )
        .bind(username)
        .fetch_optional(&self.pool)
        .await
        .map_err(internal)?;
        if listed.is_some() {
            return Ok(true);
        }
        let admin: Option<i64> =
            sqlx::query_scalar("SELECT 1 FROM users WHERE username = ? AND role = 'admin' LIMIT 1")
                .bind(username)
                .fetch_optional(&self.pool)
                .await
                .map_err(internal)?;
        Ok(admin.is_some())
    }

    pub async fn create_user(
        &self,
        actor_id: i64,
        username: &str,
        password_hash: &str,
        role: &str,
        profile: &Profile,
        ip: Option<&str>,
    ) -> AppResult<UserView> {
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let result = sqlx::query(
            "INSERT INTO users \
             (username, company, title, department, industry, bio, company_size, use_case, \
              referral_source, email, phone, role, active, password_hash) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)",
        )
        .bind(username)
        .bind(&profile.company)
        .bind(&profile.title)
        .bind(&profile.department)
        .bind(&profile.industry)
        .bind(&profile.bio)
        .bind(&profile.company_size)
        .bind(&profile.use_case)
        .bind(&profile.referral_source)
        .bind(&profile.email)
        .bind(&profile.phone)
        .bind(role)
        .bind(password_hash)
        .execute(&mut *tx)
        .await
        .map_err(|error| map_sql(error, "用户名已被占用", "无法写入用户"))?;
        let id = inserted_id(result)?;
        Db::write_event(
            &mut *tx,
            Some(actor_id),
            Some(id),
            None,
            "create_user",
            Some(username),
            ip,
        )
        .await?;
        tx.commit().await.map_err(internal)?;
        self.user_by_id(id)
            .await?
            .ok_or_else(|| ApiError::Internal("写入后无法读取用户".to_string()))
    }

    /// 返回因为禁用用户而删掉的会话哈希。
    pub async fn set_user_active(&self, id: i64, active: bool) -> AppResult<Vec<String>> {
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let updated = sqlx::query("UPDATE users SET active = ? WHERE id = ?")
            .bind(i8::from(active))
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(internal)?
            .rows_affected();
        if updated == 0 {
            return Err(ApiError::NotFound("用户不存在".to_string()));
        }
        let hashes = if active {
            Vec::new()
        } else {
            let hashes: Vec<String> =
                sqlx::query_scalar("SELECT token_hash FROM sessions WHERE user_id = ?")
                    .bind(id)
                    .fetch_all(&mut *tx)
                    .await
                    .map_err(internal)?;
            sqlx::query("DELETE FROM sessions WHERE user_id = ?")
                .bind(id)
                .execute(&mut *tx)
                .await
                .map_err(internal)?;
            hashes
        };
        tx.commit().await.map_err(internal)?;
        Ok(hashes)
    }

    /// 用户和会话同一事务提交。会话没写上时，用户行也不会留下。
    pub async fn register_with_session(
        &self,
        username: &str,
        password_hash: &str,
        profile: &Profile,
        token_hash: &str,
        ttl_secs: u64,
    ) -> AppResult<UserView> {
        let ttl = i64::try_from(ttl_secs).map_err(internal)?;
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let result = sqlx::query(
            "INSERT INTO users \
             (username, company, title, department, industry, bio, company_size, use_case, \
              referral_source, email, phone, role, active, password_hash) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'user', 1, ?)",
        )
        .bind(username)
        .bind(&profile.company)
        .bind(&profile.title)
        .bind(&profile.department)
        .bind(&profile.industry)
        .bind(&profile.bio)
        .bind(&profile.company_size)
        .bind(&profile.use_case)
        .bind(&profile.referral_source)
        .bind(&profile.email)
        .bind(&profile.phone)
        .bind(password_hash)
        .execute(&mut *tx)
        .await
        .map_err(|error| map_sql(error, "注册没有成功", "无法写入用户"))?;
        let id = inserted_id(result)?;
        let inserted = sqlx::query(
            "INSERT INTO sessions (user_id, token_hash, expires_at) \
             SELECT id, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND) \
             FROM users \
             WHERE id = ? AND active = 1 AND password_hash = ?",
        )
        .bind(token_hash)
        .bind(ttl)
        .bind(id)
        .bind(password_hash)
        .execute(&mut *tx)
        .await
        .map_err(internal)?
        .rows_affected();
        if inserted == 0 {
            return Err(ApiError::Internal("注册没有成功".to_string()));
        }
        let sql = format!("SELECT {USER_VIEW_COLUMNS} FROM users WHERE id = ?");
        let user = sqlx::query_as::<_, UserView>(&sql)
            .bind(id)
            .fetch_one(&mut *tx)
            .await
            .map_err(internal)?;
        tx.commit().await.map_err(internal)?;
        Ok(user)
    }

    /// 锁住用户行再合并缺省字段。两次同时修改不同字段时，后一次看得到前一次的结果。
    pub async fn update_profile(&self, id: i64, incoming: &ProfileBody) -> AppResult<UserView> {
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let sql = format!("SELECT {USER_COLUMNS} FROM users WHERE id = ? FOR UPDATE");
        let row = sqlx::query_as::<_, UserRow>(&sql)
            .bind(id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(internal)?;
        let Some(row) = row else {
            return Err(ApiError::NotFound("用户不存在".to_string()));
        };
        if !row.active {
            return Err(ApiError::Forbidden("账号已停用".to_string()));
        }
        let profile = check_profile(
            kept(incoming.company.as_deref(), &row.company),
            kept(incoming.title.as_deref(), &row.title),
            kept(incoming.department.as_deref(), &row.department),
            kept(incoming.industry.as_deref(), &row.industry),
            kept(incoming.bio.as_deref(), &row.bio),
            kept(incoming.email.as_deref(), &row.email),
            kept(incoming.phone.as_deref(), &row.phone),
        )
        .and_then(|profile| {
            profile.with_commercial_fields(
                kept(incoming.company_size.as_deref(), &row.company_size),
                kept(incoming.use_case.as_deref(), &row.use_case),
                kept(incoming.referral_source.as_deref(), &row.referral_source),
            )
        })
        .map_err(ApiError::BadRequest)?;
        sqlx::query(
            "UPDATE users SET company = ?, title = ?, department = ?, industry = ?, bio = ?, \
             company_size = ?, use_case = ?, referral_source = ?, email = ?, phone = ? \
             WHERE id = ?",
        )
        .bind(&profile.company)
        .bind(&profile.title)
        .bind(&profile.department)
        .bind(&profile.industry)
        .bind(&profile.bio)
        .bind(&profile.company_size)
        .bind(&profile.use_case)
        .bind(&profile.referral_source)
        .bind(&profile.email)
        .bind(&profile.phone)
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(internal)?;
        tx.commit().await.map_err(internal)?;
        let mut view = row.view();
        view.company = profile.company;
        view.title = profile.title;
        view.department = profile.department;
        view.industry = profile.industry;
        view.bio = profile.bio;
        view.company_size = profile.company_size;
        view.use_case = profile.use_case;
        view.referral_source = profile.referral_source;
        view.email = profile.email;
        view.phone = profile.phone;
        Ok(view)
    }

    /// 换密码并结束会话，返回删掉的会话哈希。`keep` 是要留下的那一个，自己改密码时不用重新登录。
    pub async fn set_password(
        &self,
        id: i64,
        password_hash: &str,
        keep: Option<&str>,
    ) -> AppResult<Vec<String>> {
        let keep = keep.unwrap_or("");
        let mut tx = self.pool.begin().await.map_err(internal)?;
        let updated = sqlx::query("UPDATE users SET password_hash = ? WHERE id = ?")
            .bind(password_hash)
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(internal)?
            .rows_affected();
        if updated == 0 {
            return Err(ApiError::NotFound("用户不存在".to_string()));
        }
        let hashes: Vec<String> = sqlx::query_scalar(
            "SELECT token_hash FROM sessions WHERE user_id = ? AND token_hash <> ?",
        )
        .bind(id)
        .bind(keep)
        .fetch_all(&mut *tx)
        .await
        .map_err(internal)?;
        sqlx::query("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?")
            .bind(id)
            .bind(keep)
            .execute(&mut *tx)
            .await
            .map_err(internal)?;
        tx.commit().await.map_err(internal)?;
        Ok(hashes)
    }

    pub async fn set_role(&self, id: i64, role: &str) -> AppResult<()> {
        let updated = sqlx::query("UPDATE users SET role = ? WHERE id = ?")
            .bind(role)
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(internal)?
            .rows_affected();
        if updated == 0 {
            return Err(ApiError::NotFound("用户不存在".to_string()));
        }
        Ok(())
    }
}

fn kept<'a>(incoming: Option<&'a str>, current: &'a str) -> &'a str {
    incoming.map(str::trim).unwrap_or(current)
}

fn escape_like(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        match ch {
            '!' | '%' | '_' => {
                out.push('!');
                out.push(ch);
            }
            _ => out.push(ch),
        }
    }
    out
}

fn cli_db(error: sqlx::Error) -> ApiError {
    ApiError::Internal(error.to_string())
}
