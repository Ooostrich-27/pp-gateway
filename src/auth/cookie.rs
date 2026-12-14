use axum::http::{header::COOKIE, HeaderMap, HeaderValue};

use crate::{
    config::Config,
    error::{internal, ApiError, AppResult},
    state::AppState,
};

use super::hash_token;

pub fn read_cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    for values in headers.get_all(COOKIE) {
        let Ok(header) = values.to_str() else {
            continue;
        };
        for part in header.split(';') {
            let Some((key, value)) = part.split_once('=') else {
                continue;
            };
            if key.trim() == name {
                return Some(value.trim().to_string());
            }
        }
    }
    None
}

pub fn session_cookie(config: &Config, token: &str) -> AppResult<HeaderValue> {
    let mut value = format!(
        "{}={token}; Path={}; HttpOnly; SameSite=Lax; Max-Age={}",
        config.cookie_name, config.cookie_path, config.session_ttl_seconds
    );
    if config.cookie_secure {
        value.push_str("; Secure");
    }
    HeaderValue::from_str(&value).map_err(internal)
}

pub fn clear_cookie(config: &Config) -> AppResult<HeaderValue> {
    let mut value = format!(
        "{}=; Path={}; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT",
        config.cookie_name, config.cookie_path
    );
    if config.cookie_secure {
        value.push_str("; Secure");
    }
    HeaderValue::from_str(&value).map_err(internal)
}

pub async fn current_user(
    state: &AppState,
    headers: &HeaderMap,
) -> AppResult<crate::domain::UserView> {
    let token = read_cookie(headers, &state.config.cookie_name)
        .ok_or_else(|| ApiError::Unauthorized("请先登录".to_string()))?;
    let token_hash = hash_token(&token);
    if !state.session_hashes.contains(&token_hash) {
        return Err(ApiError::Unauthorized("登录已失效，请重新登录".to_string()));
    }
    match state.db.user_by_session(&token_hash).await? {
        Some(user) => Ok(user),
        None => {
            if !state.db.live_session(&token_hash).await? {
                state.session_hashes.remove(&token_hash);
            }
            Err(ApiError::Unauthorized("登录已失效，请重新登录".to_string()))
        }
    }
}

pub async fn require_admin(
    state: &AppState,
    headers: &HeaderMap,
) -> AppResult<crate::domain::UserView> {
    let user = current_user(state, headers).await?;
    if user.role != "admin" {
        return Err(ApiError::Forbidden("需要管理员权限".to_string()));
    }
    Ok(user)
}
