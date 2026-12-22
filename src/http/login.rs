use std::sync::Arc;

use axum::{
    extract::State,
    http::{header::SET_COOKIE, HeaderMap, StatusCode},
    response::{IntoResponse, Redirect, Response},
    Json,
};
use serde_json::json;

use crate::{
    auth::{
        clear_cookie, current_user, hash_token, lock_peer, random_token, read_cookie,
        session_cookie, verify_password_off_thread, LockResult, LOGIN_LOCK_MESSAGE,
    },
    db::Db,
    domain::{LoginBody, UserRow},
    error::{ApiError, AppResult},
    state::AppState,
};

use super::{client_ip, login_from_value, require_origin};

struct IssuedSession {
    user: UserRow,
    token: String,
}

/// Nginx 在 401 时把原始地址放在 `X-Original-URI`，这里收成一个编码过的 `from`。
/// 只有打开页面才跳登录页。脚本发的请求要拿到 401，不然会把登录页的 HTML 当成接口数据。
#[allow(clippy::unused_async)]
pub async fn login_redirect(headers: HeaderMap) -> Response {
    if !is_navigation(&headers) {
        let error = ApiError::Unauthorized("登录已失效，请重新登录".to_string());
        return error.into_response();
    }
    let original = headers
        .get("x-original-uri")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("");
    let from = login_from_value(original);
    let location = super::ascii_location(&format!("/login?from={from}"));
    Redirect::to(&location).into_response()
}

/// 浏览器在 HTTPS 和本机地址上会带 `Sec-Fetch-Mode`。没有这个头时看它要不要 HTML。
fn is_navigation(headers: &HeaderMap) -> bool {
    let text = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
    match text("sec-fetch-mode") {
        Some(mode) => mode == "navigate",
        None => text("accept").is_some_and(|accept| accept.contains("text/html")),
    }
}

pub async fn json(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<LoginBody>,
) -> AppResult<Response> {
    let issued = issue_session(&state, &headers, &body).await?;
    let cookie = session_cookie(&state.config, &issued.token)?;
    let mut response =
        (StatusCode::OK, Json(json!({ "user": issued.user.view() }))).into_response();
    response.headers_mut().append(SET_COOKIE, cookie);
    Ok(response)
}

pub async fn logout(State(state): State<AppState>, headers: HeaderMap) -> AppResult<Response> {
    require_origin(&state, &headers)?;
    if let Some(token) = read_cookie(&headers, &state.config.cookie_name) {
        let hash = hash_token(&token);
        if state.session_hashes.contains(&hash) {
            if let Ok(Some(user)) = state.db.user_by_session(&hash).await {
                let _ = state
                    .db
                    .log_event(
                        Some(user.id),
                        None,
                        None,
                        "logout",
                        None,
                        client_ip(&headers).as_deref(),
                    )
                    .await;
            }
            state.db.delete_session(&hash).await?;
            state.session_hashes.remove(&hash);
            state.authz_cache.invalidate_token(&hash);
        }
    }
    let cookie = clear_cookie(&state.config)?;
    let mut response = Redirect::to("/login").into_response();
    response.headers_mut().append(SET_COOKIE, cookie);
    Ok(response)
}

pub async fn me(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    let user = current_user(&state, &headers).await?;
    let grants = state.db.grants_for_user(user.id).await?;
    Ok(Json(json!({ "user": user, "app_ids": grants })))
}

fn failed_login(state: &AppState, username: &str, peer: &str, ip: &str) -> ApiError {
    match state.login_lockout.record_failure(username, peer) {
        LockResult::Untracked => ApiError::TooMany(LOGIN_LOCK_MESSAGE.to_string()),
        LockResult::Locked => {
            note_login_failure(Arc::clone(&state.db), ip);
            ApiError::TooMany(LOGIN_LOCK_MESSAGE.to_string())
        }
        LockResult::Open => {
            note_login_failure(Arc::clone(&state.db), ip);
            ApiError::Unauthorized("用户名或密码不正确".to_string())
        }
    }
}

fn note_login_failure(db: Arc<Db>, ip: &str) {
    let ip = ip.to_string();
    tokio::spawn(async move {
        if let Err(error) = db
            .log_event(None, None, None, "login_failure", None, Some(&ip))
            .await
        {
            tracing::warn!(%error, "login_failure event");
        }
    });
}

async fn issue_session(
    state: &AppState,
    headers: &HeaderMap,
    body: &LoginBody,
) -> AppResult<IssuedSession> {
    require_origin(state, headers)?;
    let username = body.username.trim();
    if username.is_empty() || body.password.is_empty() {
        return Err(ApiError::BadRequest("请填写用户名和密码".to_string()));
    }
    let raw_ip = client_ip(headers);
    let peer = lock_peer(raw_ip.as_deref());
    let ip = raw_ip.unwrap_or_else(|| "unknown".to_string());
    if state.login_lockout.is_locked(username, &peer) {
        return Err(ApiError::TooMany(LOGIN_LOCK_MESSAGE.to_string()));
    }
    let ip_key = format!("login:ip:{ip}");
    if !state.login_limiter.allow(&ip_key) {
        return Err(ApiError::TooMany("尝试次数太多了，请稍后再试".to_string()));
    }
    if username.chars().count() > 40 {
        return Err(failed_login(state, username, &peer, &ip));
    }
    let row = state.db.user_by_username(username).await?;
    let name_key = match &row {
        Some(user) => format!("login:id:{}", user.id),
        None => format!("login:miss:{}", username.to_lowercase()),
    };
    if !state.login_limiter.allow(&name_key) {
        return Err(ApiError::TooMany("尝试次数太多了，请稍后再试".to_string()));
    }
    let stored = row
        .as_ref()
        .map(|user| user.password_hash.clone())
        .unwrap_or_else(|| state.dummy_hash.clone());
    let verified = verify_password_off_thread(&state.password_slots, &body.password, &stored).await;
    let Some(user) = row.filter(|user| verified && user.active) else {
        return Err(failed_login(state, username, &peer, &ip));
    };

    let token = random_token();
    let token_hash = hash_token(&token);
    let inserted = state
        .db
        .insert_session(
            user.id,
            &token_hash,
            state.config.session_ttl_seconds,
            &user.password_hash,
        )
        .await?;
    if !inserted.created {
        return Err(failed_login(state, username, &peer, &ip));
    }
    state.session_hashes.remove_many(&inserted.expired);
    state.session_hashes.insert(&token_hash);
    state.login_limiter.release(&ip_key);
    state.login_limiter.release(&name_key);
    state.login_lockout.clear(username, &peer);
    if let Err(error) = state
        .db
        .log_event(Some(user.id), None, None, "login_success", None, Some(&ip))
        .await
    {
        tracing::warn!(%error, "login_success event");
    }
    Ok(IssuedSession { user, token })
}

#[cfg(test)]
mod tests {
    use super::is_navigation;
    use axum::http::{HeaderMap, HeaderValue};

    fn headers(pairs: &[(&'static str, &'static str)]) -> HeaderMap {
        let mut map = HeaderMap::new();
        for &(name, value) in pairs {
            map.insert(name, HeaderValue::from_static(value));
        }
        map
    }

    #[test]
    fn only_page_loads_go_to_the_login_page() {
        assert!(is_navigation(&headers(&[("sec-fetch-mode", "navigate")])));
        assert!(!is_navigation(&headers(&[
            ("sec-fetch-mode", "cors"),
            ("accept", "text/html"),
        ])));
        assert!(is_navigation(&headers(&[(
            "accept",
            "text/html,application/xhtml+xml"
        )])));
        assert!(!is_navigation(&headers(&[("accept", "*/*")])));
        assert!(!is_navigation(&HeaderMap::new()));
    }
}
