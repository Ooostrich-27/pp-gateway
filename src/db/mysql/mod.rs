//! MySQL 8 驱动。建表脚本是 `deploy/sql/mysql/001_schema.sql`，由 DBA 在空库执行。
//! 进程不执行 DDL。`user_app_grants.expires_at` 由这份脚本建出，NULL 表示不过期。

/// 到点（含）就不算打开。NULL 表示不过期。比较用 `UTC_TIMESTAMP()`，和写入的 UTC DATETIME 同一套钟。
pub(crate) const GRANT_STILL_OPEN: &str = "(expires_at IS NULL OR expires_at > UTC_TIMESTAMP())";

/// 看板按北京时间分天。库里和会话时区都是 UTC，换算只发生在分组时。
pub(crate) const LOCAL_OFFSET: &str = "INTERVAL 8 HOUR";

pub(crate) fn grant_still_open(alias: &str) -> String {
    GRANT_STILL_OPEN.replace("expires_at", &format!("{alias}.expires_at"))
}

mod apps;
mod events;
mod insights;
mod notes;
mod sessions;
mod usage;
mod users;

pub use apps::PendingApp;
pub use events::EventListQuery;

use sqlx::mysql::{MySqlConnectOptions, MySqlPool, MySqlPoolOptions, MySqlSslMode};

use crate::{
    config::Config,
    error::{internal, ApiError, AppResult},
};

pub(crate) const USER_COLUMNS: &str = "\
CAST(id AS SIGNED) AS id, username, company, title, department, industry, bio, \
company_size, use_case, referral_source, email, phone, \
role, active, password_hash, CAST(UNIX_TIMESTAMP(created_at) AS SIGNED) AS created_at";

pub(crate) const USER_VIEW_COLUMNS: &str = "\
CAST(id AS SIGNED) AS id, username, company, title, department, industry, bio, \
company_size, use_case, referral_source, email, phone, \
role, active, CAST(UNIX_TIMESTAMP(created_at) AS SIGNED) AS created_at";

const SCHEMA_PROBE: &str = "\
SELECT (SELECT 1 FROM users LIMIT 1), \
       (SELECT 1 FROM sessions LIMIT 1), \
       (SELECT archived_at FROM apps LIMIT 1), \
       (SELECT 1 FROM user_app_grants LIMIT 1), \
       (SELECT 1 FROM events LIMIT 1), \
       (SELECT 1 FROM notes LIMIT 1), \
       (SELECT visits FROM app_usage LIMIT 1)";

#[derive(Clone)]
pub struct Db {
    pool: MySqlPool,
}

impl Db {
    pub async fn connect(config: &Config) -> AppResult<Self> {
        let pool = MySqlPoolOptions::new()
            .max_connections(config.db_pool_size)
            .connect_with(connect_options(config))
            .await
            .map_err(|error| ApiError::Internal(format!("无法连接数据库：{error}")))?;
        probe(&pool).await?;
        Ok(Self { pool })
    }

    pub async fn ping(&self) -> AppResult<()> {
        sqlx::query("SELECT 1")
            .execute(&self.pool)
            .await
            .map_err(internal)?;
        Ok(())
    }
}

fn connect_options(config: &Config) -> MySqlConnectOptions {
    let mut options = MySqlConnectOptions::new()
        .host(&config.db_host)
        .port(config.db_port)
        .username(&config.db_user)
        .password(&config.db_password)
        .database(&config.db_name);
    if config.db_ssl {
        options = match &config.db_ssl_ca_file {
            Some(ca_file) => options.ssl_mode(MySqlSslMode::VerifyCa).ssl_ca(ca_file),
            None => options.ssl_mode(MySqlSslMode::Required),
        };
    }
    options
}

async fn probe(pool: &MySqlPool) -> AppResult<()> {
    match sqlx::query(SCHEMA_PROBE).fetch_optional(pool).await {
        Ok(_) => Ok(()),
        Err(error) if missing_table(&error) => Err(ApiError::Internal(
            "数据库里还没有 pp-gateway 的表。进程不会建表。请让 DBA 在空库执行 deploy/sql/mysql/001_schema.sql，再按 002_app_grants.sql 授予 SELECT、INSERT、UPDATE、DELETE。"
                .to_string(),
        )),
        Err(error) if missing_column(&error) => Err(ApiError::Internal(
            "数据表缺少需要的列，和 deploy/sql/mysql/001_schema.sql 对不上。进程不会改表。请让 DBA 用这份脚本重新建库。"
                .to_string(),
        )),
        Err(error) if access_denied(&error) => Err(ApiError::Internal(
            "运行账号读不到 pp-gateway 的表。请让 DBA 确认已经执行 deploy/sql/mysql/001_schema.sql，并按 002_app_grants.sql 授予 SELECT、INSERT、UPDATE、DELETE。进程没有建表语句。"
                .to_string(),
        )),
        Err(error) => Err(ApiError::Internal(format!("无法读取数据表：{error}"))),
    }
}

fn missing_table(error: &sqlx::Error) -> bool {
    mysql_code_is(error, "1146")
}

fn missing_column(error: &sqlx::Error) -> bool {
    mysql_code_is(error, "1054")
}

fn access_denied(error: &sqlx::Error) -> bool {
    mysql_code_is(error, "1044") || mysql_code_is(error, "1142")
}

fn mysql_code_is(error: &sqlx::Error, expected: &str) -> bool {
    error
        .as_database_error()
        .and_then(|db| db.code())
        .is_some_and(|code| code == expected)
}

pub(crate) fn inserted_id(result: sqlx::mysql::MySqlQueryResult) -> AppResult<i64> {
    i64::try_from(result.last_insert_id()).map_err(internal)
}

pub(crate) fn map_sql(error: sqlx::Error, conflict: &str, missing: &str) -> ApiError {
    if let Some(db) = error.as_database_error() {
        if db.is_unique_violation() {
            return ApiError::Conflict(conflict.to_string());
        }
        if db.is_foreign_key_violation() {
            return ApiError::NotFound(missing.to_string());
        }
    }
    internal(error)
}

#[cfg(test)]
mod tests {
    #[test]
    fn due_grant_is_closed() {
        assert_eq!(
            super::GRANT_STILL_OPEN,
            "(expires_at IS NULL OR expires_at > UTC_TIMESTAMP())"
        );
        assert_eq!(
            super::grant_still_open("g"),
            "(g.expires_at IS NULL OR g.expires_at > UTC_TIMESTAMP())"
        );
    }
}
