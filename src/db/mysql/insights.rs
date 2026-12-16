use serde::Serialize;
use sqlx::FromRow;

use crate::error::{internal, AppResult};

use super::Db;

#[derive(Debug, Serialize, FromRow)]
struct AppInsight {
    id: i64,
    name: String,
    path_prefix: String,
    granted_users: i64,
    testers: i64,
    repeat_testers: i64,
    allow_hits: i64,
    last_seen: Option<i64>,
    denies: i64,
    notes: i64,
    bugs: i64,
    features: i64,
    intents: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct MixRow {
    label: String,
    people: i64,
    active_testers: i64,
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

#[derive(Debug, Serialize, FromRow)]
struct FeedbackAttributionRow {
    id: i64,
    category: String,
    content: String,
    created_at: i64,
    user_id: i64,
    username: String,
    company: String,
    company_size: String,
    industry: String,
    title: String,
    app_id: Option<i64>,
    app_name: Option<String>,
    allow_hits: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct LeadRow {
    user_id: i64,
    username: String,
    company: String,
    company_size: String,
    industry: String,
    title: String,
    use_case: String,
    referral_source: String,
    apps_used: i64,
    total_hits: i64,
    notes_count: i64,
    last_seen: i64,
}

impl Db {
    pub async fn insights(&self) -> AppResult<serde_json::Value> {
        let open_grant = super::grant_still_open("g");
        let apps_sql = format!(
            "SELECT CAST(a.id AS SIGNED) AS id, a.name, a.path_prefix, \
                    CAST((SELECT COUNT(DISTINCT g.user_id) FROM user_app_grants g \
                          WHERE g.app_id = a.id AND {open_grant}) AS SIGNED) AS granted_users, \
                    CAST(COUNT(DISTINCT u.user_id) AS SIGNED) AS testers, \
                    CAST(COUNT(DISTINCT CASE WHEN u.allow_hits >= 2 THEN u.user_id END) AS SIGNED) AS repeat_testers, \
                    CAST(COALESCE(SUM(u.allow_hits), 0) AS SIGNED) AS allow_hits, \
                    CAST(UNIX_TIMESTAMP(MAX(u.last_seen)) AS SIGNED) AS last_seen, \
                    CAST((SELECT COUNT(*) FROM events e \
                          WHERE e.app_id = a.id AND e.action = 'authz_deny') AS SIGNED) AS denies, \
                    CAST((SELECT COUNT(*) FROM notes n WHERE n.app_id = a.id) AS SIGNED) AS notes, \
                    CAST((SELECT COUNT(*) FROM notes n WHERE n.app_id = a.id AND n.category = 'bug') AS SIGNED) AS bugs, \
                    CAST((SELECT COUNT(*) FROM notes n WHERE n.app_id = a.id AND n.category = 'feature') AS SIGNED) AS features, \
                    CAST((SELECT COUNT(*) FROM notes n WHERE n.app_id = a.id AND n.category = 'intent') AS SIGNED) AS intents \
             FROM apps a \
             LEFT JOIN app_usage u ON u.app_id = a.id \
             GROUP BY a.id, a.name, a.path_prefix \
             ORDER BY testers DESC, a.id ASC"
        );
        let apps = sqlx::query_as::<_, AppInsight>(&apps_sql)
            .fetch_all(&self.pool)
            .await
            .map_err(internal)?;

        let companies = mix(self, MixField::Company).await?;
        let industries = mix(self, MixField::Industry).await?;
        let company_sizes = mix(self, MixField::CompanySize).await?;
        let referral_sources = mix(self, MixField::ReferralSource).await?;
        let use_cases = mix(self, MixField::UseCase).await?;

        let cross = sqlx::query_as::<_, CrossRow>(
            "SELECT CAST(u.id AS SIGNED) AS user_id, u.username, u.company, u.industry, u.title, \
                    CAST(a.id AS SIGNED) AS app_id, a.name AS app_name, \
                    CAST(s.allow_hits AS SIGNED) AS allow_hits, \
                    CAST(UNIX_TIMESTAMP(s.last_seen) AS SIGNED) AS last_seen \
             FROM app_usage s \
             JOIN users u ON u.id = s.user_id \
             JOIN apps a ON a.id = s.app_id \
             ORDER BY s.last_seen DESC LIMIT 500",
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

        let granted_users_sql = format!(
            "SELECT CAST(COUNT(DISTINCT g.user_id) AS SIGNED) FROM user_app_grants g WHERE {open_grant}"
        );
        let granted_users: i64 = sqlx::query_scalar(&granted_users_sql)
            .fetch_one(&self.pool)
            .await
            .map_err(internal)?;
        let active_trial_users: i64 =
            sqlx::query_scalar("SELECT CAST(COUNT(DISTINCT user_id) AS SIGNED) FROM app_usage")
                .fetch_one(&self.pool)
                .await
                .map_err(internal)?;
        let repeat_trial_users: i64 = sqlx::query_scalar(
            "SELECT CAST(COUNT(DISTINCT user_id) AS SIGNED) FROM app_usage \
             WHERE allow_hits >= 2 OR DATE(last_seen) > DATE(first_seen)",
        )
        .fetch_one(&self.pool)
        .await
        .map_err(internal)?;
        let feedback_users: i64 =
            sqlx::query_scalar("SELECT CAST(COUNT(DISTINCT user_id) AS SIGNED) FROM notes")
                .fetch_one(&self.pool)
                .await
                .map_err(internal)?;

        let feedback_attribution = sqlx::query_as::<_, FeedbackAttributionRow>(
            "SELECT CAST(n.id AS SIGNED) AS id, n.category, n.content, \
                    CAST(UNIX_TIMESTAMP(n.created_at) AS SIGNED) AS created_at, \
                    CAST(u.id AS SIGNED) AS user_id, u.username, u.company, u.company_size, \
                    u.industry, u.title, CAST(n.app_id AS SIGNED) AS app_id, \
                    a.name AS app_name, \
                    CAST(COALESCE(s.allow_hits, 0) AS SIGNED) AS allow_hits \
             FROM notes n \
             JOIN users u ON u.id = n.user_id \
             LEFT JOIN apps a ON a.id = n.app_id \
             LEFT JOIN app_usage s ON s.user_id = n.user_id AND s.app_id = n.app_id \
             ORDER BY n.id DESC LIMIT 30",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(internal)?;

        let high_intent_leads = sqlx::query_as::<_, LeadRow>(
            "SELECT CAST(u.id AS SIGNED) AS user_id, u.username, u.company, u.company_size, \
                    u.industry, u.title, u.use_case, u.referral_source, \
                    CAST(COUNT(DISTINCT s.app_id) AS SIGNED) AS apps_used, \
                    CAST(COALESCE(SUM(s.allow_hits), 0) AS SIGNED) AS total_hits, \
                    CAST((SELECT COUNT(*) FROM notes n WHERE n.user_id = u.id) AS SIGNED) AS notes_count, \
                    CAST(UNIX_TIMESTAMP(MAX(s.last_seen)) AS SIGNED) AS last_seen \
             FROM app_usage s \
             JOIN users u ON u.id = s.user_id \
             WHERE u.active = 1 \
             GROUP BY u.id, u.username, u.company, u.company_size, u.industry, \
                      u.title, u.use_case, u.referral_source \
             ORDER BY total_hits DESC, last_seen DESC LIMIT 15",
        )
        .fetch_all(&self.pool)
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
            "company_sizes": company_sizes,
            "referral_sources": referral_sources,
            "use_cases": use_cases,
            "funnel": {
                "registered_users": roster,
                "granted_users": granted_users,
                "logged_in_users": portal_people,
                "active_trial_users": active_trial_users,
                "repeat_trial_users": repeat_trial_users,
                "feedback_users": feedback_users,
            },
            "cross": cross,
            "feedback_attribution": feedback_attribution,
            "high_intent_leads": high_intent_leads,
            "logins_by_day": logins,
        }))
    }
}

enum MixField {
    Company,
    Industry,
    CompanySize,
    ReferralSource,
    UseCase,
}

async fn mix(db: &Db, field: MixField) -> AppResult<Vec<MixRow>> {
    let (column, empty) = match field {
        MixField::Company => ("u.company", "未填公司"),
        MixField::Industry => ("u.industry", "未填行业"),
        MixField::CompanySize => ("u.company_size", "未填规模"),
        MixField::ReferralSource => ("u.referral_source", "未填渠道"),
        MixField::UseCase => ("u.use_case", "未填场景"),
    };
    let sql = format!(
        "SELECT CASE WHEN TRIM({column}) = '' THEN ? ELSE {column} END AS label, \
                CAST(COUNT(DISTINCT u.id) AS SIGNED) AS people, \
                CAST(COUNT(DISTINCT CASE WHEN s.user_id IS NOT NULL THEN u.id END) AS SIGNED) AS active_testers \
         FROM users u \
         LEFT JOIN app_usage s ON s.user_id = u.id \
         GROUP BY label \
         ORDER BY people DESC, active_testers DESC LIMIT 20"
    );
    sqlx::query_as::<_, MixRow>(&sql)
        .bind(empty)
        .fetch_all(&db.pool)
        .await
        .map_err(internal)
}
