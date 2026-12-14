use serde::Serialize;
use sqlx::FromRow;

use crate::error::{internal, AppResult};

use super::Db;

#[derive(Debug, Serialize, FromRow)]
struct AppInsight {
    id: i64,
    name: String,
    path_prefix: String,
    testers: i64,
    allow_hits: i64,
    last_seen: Option<i64>,
    denies: i64,
    notes: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct MixRow {
    label: String,
    people: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct CrossRow {
    user_id: i64,
    username: String,
    company: String,
    industry: String,
    title: String,
    app_id: i64,
    app_name: String,
    allow_hits: i64,
    last_seen: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct DayRow {
    day: String,
    logins: i64,
}

impl Db {
    pub async fn insights(&self) -> AppResult<serde_json::Value> {
        let apps = sqlx::query_as::<_, AppInsight>(
            "SELECT CAST(a.id AS SIGNED) AS id, a.name, a.path_prefix, \
                    CAST(COUNT(DISTINCT u.user_id) AS SIGNED) AS testers, \
                    CAST(COALESCE(SUM(u.allow_hits), 0) AS SIGNED) AS allow_hits, \
                    CAST(UNIX_TIMESTAMP(MAX(u.last_seen)) AS SIGNED) AS last_seen, \
                    CAST((SELECT COUNT(*) FROM events e \
                          WHERE e.app_id = a.id AND e.action = 'authz_deny') AS SIGNED) AS denies, \
                    CAST((SELECT COUNT(*) FROM notes n WHERE n.app_id = a.id) AS SIGNED) AS notes \
             FROM apps a \
             LEFT JOIN app_usage u ON u.app_id = a.id \
             GROUP BY a.id, a.name, a.path_prefix \
             ORDER BY testers DESC, a.id ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(internal)?;

        let companies = mix(self, MixField::Company).await?;
        let industries = mix(self, MixField::Industry).await?;

        let cross = sqlx::query_as::<_, CrossRow>(
            "SELECT CAST(u.id AS SIGNED) AS user_id, u.username, u.company, u.industry, u.title, \
                    CAST(a.id AS SIGNED) AS app_id, a.name AS app_name, \
                    CAST(s.allow_hits AS SIGNED) AS allow_hits, \
                    CAST(UNIX_TIMESTAMP(s.last_seen) AS SIGNED) AS last_seen \
             FROM app_usage s \
             JOIN users u ON u.id = s.user_id \
             JOIN apps a ON a.id = s.app_id \
             ORDER BY s.last_seen DESC LIMIT 200",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(internal)?;

        let logins = sqlx::query_as::<_, DayRow>(
            "SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, \
                    CAST(COUNT(*) AS SIGNED) AS logins \
             FROM events \
             WHERE action = 'login_success' \
               AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 14 DAY) \
             GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d') \
             ORDER BY day ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(internal)?;

        let roster: i64 = sqlx::query_scalar("SELECT CAST(COUNT(*) AS SIGNED) FROM users")
            .fetch_one(&self.pool)
            .await
            .map_err(internal)?;
        let portal_people: i64 = sqlx::query_scalar(
            "SELECT CAST(COUNT(DISTINCT actor_id) AS SIGNED) FROM events \
             WHERE action = 'login_success' AND actor_id IS NOT NULL",
        )
        .fetch_one(&self.pool)
        .await
        .map_err(internal)?;
        let deny_count: i64 = sqlx::query_scalar(
            "SELECT CAST(COUNT(*) AS SIGNED) FROM events WHERE action = 'authz_deny'",
        )
        .fetch_one(&self.pool)
        .await
        .map_err(internal)?;

        Ok(serde_json::json!({
            "roster": roster,
            "app_count": apps.len(),
            "portal_people": portal_people,
            "deny_count": deny_count,
            "apps": apps,
            "companies": companies,
            "industries": industries,
            "cross": cross,
            "logins_by_day": logins,
        }))
    }
}

enum MixField {
    Company,
    Industry,
}

async fn mix(db: &Db, field: MixField) -> AppResult<Vec<MixRow>> {
    let (sql, empty) = match field {
        MixField::Company => (
            "SELECT CASE WHEN TRIM(company) = '' THEN ? ELSE company END AS label, \
                    CAST(COUNT(*) AS SIGNED) AS people \
             FROM users GROUP BY label ORDER BY people DESC LIMIT 12",
            "未填公司",
        ),
        MixField::Industry => (
            "SELECT CASE WHEN TRIM(industry) = '' THEN ? ELSE industry END AS label, \
                    CAST(COUNT(*) AS SIGNED) AS people \
             FROM users GROUP BY label ORDER BY people DESC LIMIT 12",
            "未填行业",
        ),
    };
    sqlx::query_as::<_, MixRow>(sql)
        .bind(empty)
        .fetch_all(&db.pool)
        .await
        .map_err(internal)
}
