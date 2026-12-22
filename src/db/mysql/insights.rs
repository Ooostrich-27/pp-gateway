use serde::Serialize;
use sqlx::FromRow;

use crate::error::{internal, AppResult};

use super::{Db, LOCAL_OFFSET};

// 口径写在 docs/insights.md。这里的「人」都只数 role = 'user'：管理员自己点开原型、自己写的留言都不算。

/// 客群画像的维度：users 里的列，和没填时显示的名字。
const SEGMENTS: [(&str, &str); 7] = [
    ("industry", "未填行业"),
    ("company_size", "未填规模"),
    ("department", "未填部门"),
    ("title", "未填职位"),
    ("use_case", "未填场景"),
    ("referral_source", "未填渠道"),
    ("company", "未填公司"),
];

/// 用过原型的人一定被授权过，也一定登录过。授权收回、旧事件清掉之后仍按这个算，漏斗才不会倒挂。
const USED: &str = "EXISTS (SELECT 1 FROM app_usage s WHERE s.user_id = u.id)";
const REPEATED: &str =
    "EXISTS (SELECT 1 FROM app_usage s WHERE s.user_id = u.id AND s.visits >= 2)";

#[derive(Debug, Serialize, FromRow)]
struct AppInsight {
    id: i64,
    name: String,
    path_prefix: String,
    granted_users: i64,
    testers: i64,
    repeat_testers: i64,
    visits: i64,
    allow_hits: i64,
    last_seen: Option<i64>,
    denies: i64,
    notes: i64,
    bugs: i64,
    features: i64,
    intents: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct SegmentRow {
    label: String,
    people: i64,
    granted: i64,
    testers: i64,
    repeat_testers: i64,
    feedback: i64,
    intents: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct SegmentAppRow {
    label: String,
    app_id: i64,
    testers: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct Activation {
    day: i64,
    three_days: i64,
    week: i64,
    later: i64,
    never: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct ProfileFill {
    industry: i64,
    department: i64,
    company_size: i64,
    use_case: i64,
    referral_source: i64,
    bio: i64,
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
    visits: i64,
    active_days: i64,
    allow_hits: i64,
    last_seen: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct DayRow {
    day: String,
    logins: i64,
    signups: i64,
    first_trials: i64,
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
    visits: i64,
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
    total_visits: i64,
    active_days: i64,
    total_hits: i64,
    notes_count: i64,
    intent_notes: i64,
    last_seen: i64,
}

#[derive(Debug, FromRow)]
struct Totals {
    roster: i64,
    granted_users: i64,
    logged_in_users: i64,
    active_trial_users: i64,
    repeat_trial_users: i64,
    feedback_users: i64,
    deny_count: i64,
}

impl Db {
    pub async fn insights(&self) -> AppResult<serde_json::Value> {
        let open_grant = super::grant_still_open("g");
        let app_notes = "SELECT COUNT(*) FROM notes n \
                         JOIN users nu ON nu.id = n.user_id AND nu.role = 'user' \
                         WHERE n.app_id = a.id";
        let apps_sql = format!(
            "SELECT CAST(a.id AS SIGNED) AS id, a.name, a.path_prefix, \
                    CAST((SELECT COUNT(*) FROM user_app_grants g \
                          JOIN users gu ON gu.id = g.user_id AND gu.role = 'user' \
                          WHERE g.app_id = a.id AND {open_grant}) AS SIGNED) AS granted_users, \
                    CAST(COUNT(u.user_id) AS SIGNED) AS testers, \
                    CAST(COUNT(CASE WHEN u.visits >= 2 THEN 1 END) AS SIGNED) AS repeat_testers, \
                    CAST(COALESCE(SUM(u.visits), 0) AS SIGNED) AS visits, \
                    CAST(COALESCE(SUM(u.allow_hits), 0) AS SIGNED) AS allow_hits, \
                    CAST(UNIX_TIMESTAMP(MAX(u.last_seen)) AS SIGNED) AS last_seen, \
                    CAST((SELECT COUNT(*) FROM events e \
                          WHERE e.app_id = a.id AND e.action = 'authz_deny' \
                            AND e.created_at >= UTC_TIMESTAMP() - INTERVAL 7 DAY) AS SIGNED) AS denies, \
                    CAST(({app_notes}) AS SIGNED) AS notes, \
                    CAST(({app_notes} AND n.category = 'bug') AS SIGNED) AS bugs, \
                    CAST(({app_notes} AND n.category = 'feature') AS SIGNED) AS features, \
                    CAST(({app_notes} AND n.category = 'intent') AS SIGNED) AS intents \
             FROM apps a \
             LEFT JOIN (app_usage u JOIN users p ON p.id = u.user_id AND p.role = 'user') \
                    ON u.app_id = a.id \
             WHERE a.archived_at IS NULL \
             GROUP BY a.id, a.name, a.path_prefix \
             ORDER BY testers DESC, a.id ASC"
        );
        let apps = sqlx::query_as::<_, AppInsight>(&apps_sql)
            .fetch_all(&self.pool)
            .await
            .map_err(internal)?;

        let mut segments = serde_json::Map::new();
        for (column, blank) in SEGMENTS {
            let value = segment(self, column, blank, &open_grant).await?;
            segments.insert(column.to_owned(), value);
        }

        let cross = sqlx::query_as::<_, CrossRow>(
            "SELECT CAST(u.id AS SIGNED) AS user_id, u.username, u.company, u.industry, u.title, \
                    CAST(a.id AS SIGNED) AS app_id, a.name AS app_name, \
                    CAST(s.visits AS SIGNED) AS visits, \
                    CAST(s.active_days AS SIGNED) AS active_days, \
                    CAST(s.allow_hits AS SIGNED) AS allow_hits, \
                    CAST(UNIX_TIMESTAMP(s.last_seen) AS SIGNED) AS last_seen \
             FROM app_usage s \
             JOIN users u ON u.id = s.user_id AND u.role = 'user' \
             JOIN apps a ON a.id = s.app_id \
             ORDER BY s.last_seen DESC LIMIT 500",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(internal)?;

        // 注册会直接登录，所以注册也算一次登录。没有人的日子补 0，折线才不会跳过去。
        let days_sql = format!(
            "WITH RECURSIVE days (d) AS ( \
                 SELECT DATE(UTC_TIMESTAMP() + {LOCAL_OFFSET}) - INTERVAL 13 DAY \
                 UNION ALL \
                 SELECT d + INTERVAL 1 DAY FROM days \
                 WHERE d < DATE(UTC_TIMESTAMP() + {LOCAL_OFFSET}) \
             ), login_days AS ( \
                 SELECT DATE(e.created_at + {LOCAL_OFFSET}) AS d, COUNT(*) AS n \
                 FROM events e JOIN users u ON u.id = e.actor_id AND u.role = 'user' \
                 WHERE e.action IN ('login_success', 'register_success') \
                   AND e.created_at >= UTC_TIMESTAMP() - INTERVAL 15 DAY \
                 GROUP BY DATE(e.created_at + {LOCAL_OFFSET}) \
             ), signup_days AS ( \
                 SELECT DATE(u.created_at + {LOCAL_OFFSET}) AS d, COUNT(*) AS n \
                 FROM users u \
                 WHERE u.role = 'user' AND u.created_at >= UTC_TIMESTAMP() - INTERVAL 15 DAY \
                 GROUP BY DATE(u.created_at + {LOCAL_OFFSET}) \
             ), firsts AS ( \
                 SELECT s.user_id, MIN(s.first_seen) AS first_seen \
                 FROM app_usage s JOIN users u ON u.id = s.user_id AND u.role = 'user' \
                 GROUP BY s.user_id \
             ), trial_days AS ( \
                 SELECT DATE(f.first_seen + {LOCAL_OFFSET}) AS d, COUNT(*) AS n \
                 FROM firsts f \
                 GROUP BY DATE(f.first_seen + {LOCAL_OFFSET}) \
             ) \
             SELECT DATE_FORMAT(days.d, '%Y-%m-%d') AS day, \
                    CAST(COALESCE(l.n, 0) AS SIGNED) AS logins, \
                    CAST(COALESCE(r.n, 0) AS SIGNED) AS signups, \
                    CAST(COALESCE(t.n, 0) AS SIGNED) AS first_trials \
             FROM days \
             LEFT JOIN login_days l ON l.d = days.d \
             LEFT JOIN signup_days r ON r.d = days.d \
             LEFT JOIN trial_days t ON t.d = days.d \
             ORDER BY days.d ASC"
        );
        let days = sqlx::query_as::<_, DayRow>(&days_sql)
            .fetch_all(&self.pool)
            .await
            .map_err(internal)?;

        let activation = sqlx::query_as::<_, Activation>(
            "SELECT CAST(COUNT(CASE WHEN w.waited < 24 THEN 1 END) AS SIGNED) AS day, \
                    CAST(COUNT(CASE WHEN w.waited >= 24 AND w.waited < 72 THEN 1 END) AS SIGNED) AS three_days, \
                    CAST(COUNT(CASE WHEN w.waited >= 72 AND w.waited < 168 THEN 1 END) AS SIGNED) AS week, \
                    CAST(COUNT(CASE WHEN w.waited >= 168 THEN 1 END) AS SIGNED) AS later, \
                    CAST(COUNT(CASE WHEN w.waited IS NULL THEN 1 END) AS SIGNED) AS never \
             FROM (SELECT TIMESTAMPDIFF(HOUR, u.created_at, MIN(s.first_seen)) AS waited \
                   FROM users u LEFT JOIN app_usage s ON s.user_id = u.id \
                   WHERE u.role = 'user' \
                   GROUP BY u.id, u.created_at) w",
        )
        .fetch_one(&self.pool)
        .await
        .map_err(internal)?;

        let profile_fill = sqlx::query_as::<_, ProfileFill>(
            "SELECT CAST(COUNT(CASE WHEN TRIM(u.industry) <> '' THEN 1 END) AS SIGNED) AS industry, \
                    CAST(COUNT(CASE WHEN TRIM(u.department) <> '' THEN 1 END) AS SIGNED) AS department, \
                    CAST(COUNT(CASE WHEN TRIM(u.company_size) <> '' THEN 1 END) AS SIGNED) AS company_size, \
                    CAST(COUNT(CASE WHEN TRIM(u.use_case) <> '' THEN 1 END) AS SIGNED) AS use_case, \
                    CAST(COUNT(CASE WHEN TRIM(u.referral_source) <> '' THEN 1 END) AS SIGNED) AS referral_source, \
                    CAST(COUNT(CASE WHEN TRIM(u.bio) <> '' THEN 1 END) AS SIGNED) AS bio \
             FROM users u WHERE u.role = 'user'",
        )
        .fetch_one(&self.pool)
        .await
        .map_err(internal)?;

        let totals_sql = format!(
            "SELECT CAST(COUNT(*) AS SIGNED) AS roster, \
                    CAST(COUNT(CASE WHEN {USED} OR EXISTS ( \
                        SELECT 1 FROM user_app_grants g \
                        WHERE g.user_id = u.id AND {open_grant}) THEN 1 END) AS SIGNED) AS granted_users, \
                    CAST(COUNT(CASE WHEN {USED} OR EXISTS ( \
                        SELECT 1 FROM events e WHERE e.actor_id = u.id \
                          AND e.action IN ('login_success', 'register_success')) THEN 1 END) AS SIGNED) AS logged_in_users, \
                    CAST(COUNT(CASE WHEN {USED} THEN 1 END) AS SIGNED) AS active_trial_users, \
                    CAST(COUNT(CASE WHEN {REPEATED} THEN 1 END) AS SIGNED) AS repeat_trial_users, \
                    CAST(COUNT(CASE WHEN EXISTS ( \
                        SELECT 1 FROM notes n WHERE n.user_id = u.id) THEN 1 END) AS SIGNED) AS feedback_users, \
                    CAST((SELECT COUNT(*) FROM events e WHERE e.action = 'authz_deny' \
                          AND e.created_at >= UTC_TIMESTAMP() - INTERVAL 7 DAY) AS SIGNED) AS deny_count \
             FROM users u WHERE u.role = 'user'"
        );
        let totals = sqlx::query_as::<_, Totals>(&totals_sql)
            .fetch_one(&self.pool)
            .await
            .map_err(internal)?;

        let feedback_attribution = sqlx::query_as::<_, FeedbackAttributionRow>(
            "SELECT CAST(n.id AS SIGNED) AS id, n.category, n.content, \
                    CAST(UNIX_TIMESTAMP(n.created_at) AS SIGNED) AS created_at, \
                    CAST(u.id AS SIGNED) AS user_id, u.username, u.company, u.company_size, \
                    u.industry, u.title, CAST(n.app_id AS SIGNED) AS app_id, \
                    a.name AS app_name, \
                    CAST(COALESCE(s.visits, 0) AS SIGNED) AS visits, \
                    CAST(COALESCE(s.allow_hits, 0) AS SIGNED) AS allow_hits \
             FROM notes n \
             JOIN users u ON u.id = n.user_id AND u.role = 'user' \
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
                    CAST(SUM(s.visits) AS SIGNED) AS total_visits, \
                    CAST(MAX(s.active_days) AS SIGNED) AS active_days, \
                    CAST(SUM(s.allow_hits) AS SIGNED) AS total_hits, \
                    CAST((SELECT COUNT(*) FROM notes n WHERE n.user_id = u.id) AS SIGNED) AS notes_count, \
                    CAST((SELECT COUNT(*) FROM notes n \
                          WHERE n.user_id = u.id AND n.category = 'intent') AS SIGNED) AS intent_notes, \
                    CAST(UNIX_TIMESTAMP(MAX(s.last_seen)) AS SIGNED) AS last_seen \
             FROM app_usage s \
             JOIN users u ON u.id = s.user_id \
             WHERE u.active = 1 AND u.role = 'user' \
             GROUP BY u.id, u.username, u.company, u.company_size, u.industry, \
                      u.title, u.use_case, u.referral_source \
             ORDER BY intent_notes DESC, total_visits DESC, notes_count DESC, last_seen DESC LIMIT 15",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(internal)?;

        Ok(serde_json::json!({
            "roster": totals.roster,
            "app_count": apps.len(),
            "deny_count": totals.deny_count,
            "apps": apps,
            "funnel": {
                "granted_users": totals.granted_users,
                "logged_in_users": totals.logged_in_users,
                "active_trial_users": totals.active_trial_users,
                "repeat_trial_users": totals.repeat_trial_users,
                "feedback_users": totals.feedback_users,
            },
            "activation": activation,
            "profile_fill": profile_fill,
            "segments": segments,
            "days": days,
            "cross": cross,
            "feedback_attribution": feedback_attribution,
            "high_intent_leads": high_intent_leads,
        }))
    }
}

/// 一个画像维度：每组人走到哪一步，以及每组人各用了哪些原型。
async fn segment(
    db: &Db,
    column: &str,
    blank: &str,
    open_grant: &str,
) -> AppResult<serde_json::Value> {
    let label = format!("COALESCE(NULLIF(TRIM(u.{column}), ''), ?)");
    let rows_sql = format!(
        "SELECT t.label, \
                CAST(COUNT(*) AS SIGNED) AS people, \
                CAST(COUNT(CASE WHEN t.used OR t.has_grant THEN 1 END) AS SIGNED) AS granted, \
                CAST(COUNT(CASE WHEN t.used THEN 1 END) AS SIGNED) AS testers, \
                CAST(COUNT(CASE WHEN t.repeated THEN 1 END) AS SIGNED) AS repeat_testers, \
                CAST(COUNT(CASE WHEN t.noted THEN 1 END) AS SIGNED) AS feedback, \
                CAST(COUNT(CASE WHEN t.intended THEN 1 END) AS SIGNED) AS intents \
         FROM (SELECT {label} AS label, \
                      {USED} AS used, \
                      {REPEATED} AS repeated, \
                      EXISTS (SELECT 1 FROM user_app_grants g \
                              WHERE g.user_id = u.id AND {open_grant}) AS has_grant, \
                      EXISTS (SELECT 1 FROM notes n WHERE n.user_id = u.id) AS noted, \
                      EXISTS (SELECT 1 FROM notes n \
                              WHERE n.user_id = u.id AND n.category = 'intent') AS intended \
               FROM users u WHERE u.role = 'user') t \
         GROUP BY t.label \
         ORDER BY people DESC, testers DESC LIMIT 12"
    );
    let rows = sqlx::query_as::<_, SegmentRow>(&rows_sql)
        .bind(blank)
        .fetch_all(&db.pool)
        .await
        .map_err(internal)?;

    let apps_sql = format!(
        "SELECT t.label, CAST(t.app_id AS SIGNED) AS app_id, CAST(COUNT(*) AS SIGNED) AS testers \
         FROM (SELECT {label} AS label, s.app_id \
               FROM app_usage s \
               JOIN users u ON u.id = s.user_id AND u.role = 'user' \
               JOIN apps a ON a.id = s.app_id AND a.archived_at IS NULL) t \
         GROUP BY t.label, t.app_id"
    );
    let mut apps = sqlx::query_as::<_, SegmentAppRow>(&apps_sql)
        .bind(blank)
        .fetch_all(&db.pool)
        .await
        .map_err(internal)?;
    // 只留上面列出的组。库里不分大小写，SaaS 和 saas 是一组，名字以上面那份为准。
    apps.retain_mut(|cell| {
        let name = cell.label.to_lowercase();
        match rows.iter().find(|row| row.label.to_lowercase() == name) {
            Some(row) => {
                cell.label.clone_from(&row.label);
                true
            }
            None => false,
        }
    });

    Ok(serde_json::json!({ "rows": rows, "apps": apps }))
}
