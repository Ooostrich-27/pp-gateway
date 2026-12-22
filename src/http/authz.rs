use std::sync::Arc;
use std::time::{Duration, SystemTime};

use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};

use crate::{
    auth::{hash_token, read_cookie, AuthzCacheInsert},
    domain::{same_prefix, utc_datetime_to_unix, AppView, SessionAccess},
    error::{ApiError, AppResult},
    state::AppState,
};

use super::client_ip;

pub async fn decide(State(state): State<AppState>, headers: HeaderMap) -> AppResult<Response> {
    let got = headers
        .get("x-internal-token")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("");
    if !token_eq(&state.config.internal_auth_token, got) {
        return Err(ApiError::Forbidden("内部令牌无效".to_string()));
    }

    // 路径由 Nginx 匹配，也由它决定转给哪个上游。这里只认命中的前缀，不再解析一遍原始路径。
    let gateway_app = headers
        .get("x-gateway-app")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("");
    let apps = Arc::clone(
        &state
            .apps
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner()),
    );
    let Some(app) = registered_app(&apps, gateway_app) else {
        return Err(ApiError::Forbidden("未登记的路径".to_string()));
    };

    let Some(token) = read_cookie(&headers, &state.config.cookie_name) else {
        return Err(ApiError::Unauthorized("请先登录".to_string()));
    };
    if !session_token_shape(&token) {
        return Err(ApiError::Unauthorized("请先登录".to_string()));
    }
    let token_hash = hash_token(&token);
    if !state.session_hashes.contains(&token_hash) {
        return Err(ApiError::Unauthorized("登录已失效，请重新登录".to_string()));
    }
    if let Some(cached) = state.authz_cache.get(&token_hash, app.id) {
        if !cached.allowed {
            return Err(ApiError::Forbidden("你还没有开通这个原型".to_string()));
        }
        state.record_usage(cached.user_id, app.id);
        return Ok(allow_response(cached.user_id, &cached.role, &app.slug));
    }
    let cache_generation = state.authz_cache.generation();
    let Some(user) = state.db.access_by_session(&token_hash, app.id).await? else {
        if !state.db.live_session(&token_hash).await? {
            state.session_hashes.remove(&token_hash);
            state.authz_cache.invalidate_token(&token_hash);
        }
        return Err(ApiError::Unauthorized("登录已失效，请重新登录".to_string()));
    };
    let remaining = grant_remaining(&user);
    let allowed = trial_allowed(&user) && remaining != Some(Duration::ZERO);
    state.authz_cache.insert(AuthzCacheInsert {
        token_hash: &token_hash,
        app_id: app.id,
        user_id: user.id,
        role: &user.role,
        allowed,
        max_remaining: remaining,
        expected_generation: cache_generation,
    });
    if !allowed {
        let reason = if user.has_grant == 0 {
            "no_grant"
        } else {
            "expired"
        };
        note_deny(&state, user.id, app.id, reason, client_ip(&headers));
        return Err(ApiError::Forbidden("你还没有开通这个原型".to_string()));
    }

    state.record_usage(user.id, app.id);
    Ok(allow_response(user.id, &user.role, &app.slug))
}

fn allow_response(user_id: i64, role: &str, slug: &str) -> Response {
    let mut response = StatusCode::OK.into_response();
    let headers_mut = response.headers_mut();
    if let Ok(value) = user_id.to_string().parse() {
        let _ = headers_mut.insert("x-user-id", value);
    }
    if let Ok(value) = role.parse() {
        let _ = headers_mut.insert("x-user-role", value);
    }
    if let Ok(value) = slug.parse() {
        let _ = headers_mut.insert("x-app-slug", value);
    }
    response
}

fn grant_remaining(user: &SessionAccess) -> Option<Duration> {
    if user.role == "admin" {
        return None;
    }
    let text = user.expires_at.as_deref()?;
    let expiry_unix = utc_datetime_to_unix(text)?;
    remaining_until(expiry_unix, SystemTime::now())
}

fn remaining_until(expiry_unix: i64, now: SystemTime) -> Option<Duration> {
    let expiry = SystemTime::UNIX_EPOCH
        .checked_add(Duration::from_secs(u64::try_from(expiry_unix).ok()?))?;
    Some(expiry.duration_since(now).unwrap_or(Duration::ZERO))
}

fn registered_app<'a>(apps: &'a [AppView], gateway_app: &str) -> Option<&'a AppView> {
    apps.iter()
        .find(|app| same_prefix(&app.path_prefix, gateway_app))
}

/// 管理员不看授权行。其他人要有未到期的授权。
/// `expires_at` 有字但读不成 UTC 时刻时拒绝，不能当成不过期。
fn trial_allowed(user: &SessionAccess) -> bool {
    if user.role == "admin" {
        return true;
    }
    if user.has_grant == 0 || user.open_grant == 0 {
        return false;
    }
    match user.expires_at.as_deref() {
        None => true,
        Some(text) => utc_datetime_to_unix(text).is_some(),
    }
}

fn session_token_shape(token: &str) -> bool {
    token.len() == 64
        && token
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
}

fn note_deny(
    state: &AppState,
    user_id: i64,
    app_id: i64,
    reason: &'static str,
    ip: Option<String>,
) {
    if !state.deny_dedup.first_in_window(user_id, app_id) {
        return;
    }
    let db = Arc::clone(&state.db);
    tokio::spawn(async move {
        if let Err(error) = db
            .log_event(
                Some(user_id),
                None,
                Some(app_id),
                "authz_deny",
                Some(reason),
                ip.as_deref(),
            )
            .await
        {
            tracing::warn!(%error, "authz_deny event");
        }
    });
}

fn token_eq(expected: &str, got: &str) -> bool {
    let left = expected.as_bytes();
    let right = got.as_bytes();
    let mut diff = left.len() ^ right.len();
    for index in 0..left.len().max(right.len()) {
        let x = left.get(index).copied().unwrap_or(0);
        let y = right.get(index).copied().unwrap_or(0);
        diff |= usize::from(x ^ y);
    }
    diff == 0
}

#[cfg(test)]
mod tests {
    use super::{registered_app, remaining_until, trial_allowed};
    use crate::domain::{AppView, SessionAccess};
    use std::time::{Duration, SystemTime};

    fn app(id: i64, prefix: &str) -> AppView {
        AppView {
            id,
            slug: prefix.to_string(),
            name: prefix.to_string(),
            path_prefix: prefix.to_string(),
            upstream_host: "127.0.0.1".into(),
            upstream_port: 9000 + id,
        }
    }

    #[test]
    fn only_the_exact_registered_prefix_matches() {
        let apps = vec![app(1, "/app-a/"), app(2, "/app-ab/")];
        assert_eq!(
            registered_app(&apps, "/app-a/").map(|item| item.id),
            Some(1)
        );
        assert_eq!(
            registered_app(&apps, "/app-ab/").map(|item| item.id),
            Some(2)
        );
        for prefix in ["", "/", "/other/", "/app-a/x", "/app-a/../app-ab/"] {
            assert!(registered_app(&apps, prefix).is_none(), "{prefix}");
        }
    }

    fn access(
        role: &str,
        has_grant: i64,
        expires_at: Option<&str>,
        open_grant: i64,
    ) -> SessionAccess {
        SessionAccess {
            id: 1,
            username: "ada".into(),
            role: role.into(),
            has_grant,
            expires_at: expires_at.map(str::to_string),
            open_grant,
        }
    }

    #[test]
    fn expired_or_unreadable_grant_is_denied() {
        assert!(trial_allowed(&access("admin", 0, None, 0)));
        assert!(trial_allowed(&access(
            "admin",
            1,
            Some("2000-01-01 00:00:00"),
            0
        )));
        assert!(trial_allowed(&access("user", 1, None, 1)));
        assert!(trial_allowed(&access(
            "user",
            1,
            Some("2099-01-01 00:00:00"),
            1
        )));
        assert!(!trial_allowed(&access("user", 0, None, 0)));
        assert!(!trial_allowed(&access(
            "user",
            1,
            Some("2000-01-01 00:00:00"),
            0
        )));
        assert!(!trial_allowed(&access("user", 1, Some("not-a-time"), 1)));
        assert!(!trial_allowed(&access("user", 1, None, 0)));
    }

    #[test]
    fn grant_cache_remaining_time_preserves_subsecond_expiry() {
        let now = SystemTime::UNIX_EPOCH + Duration::from_millis(100_900);
        assert_eq!(remaining_until(101, now), Some(Duration::from_millis(100)));
        assert_eq!(remaining_until(100, now), Some(Duration::ZERO));
    }
}
