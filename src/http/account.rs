use axum::{
    extract::State,
    http::{header::SET_COOKIE, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;

use crate::{
    auth::{
        hash_password_off_thread, hash_token, random_token, read_cookie, session_cookie,
        verify_password_off_thread,
    },
    domain::{
        check_password, check_profile, check_username, ChangePasswordBody, ProfileBody,
        RegisterBody, UserView,
    },
    error::ApiError,
    state::AppState,
};

use super::client_ip;

const REGISTER_FAILED: &str = "注册没有成功";

struct Registered {
    token: String,
    user: UserView,
}

pub async fn register_json(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<RegisterBody>,
) -> Result<Response, ApiError> {
    let registered = register(&state, &headers, &body).await?;
    let cookie = session_cookie(&state.config, &registered.token)?;
    let mut response = (
        StatusCode::CREATED,
        Json(json!({ "user": registered.user })),
    )
        .into_response();
    response.headers_mut().append(SET_COOKIE, cookie);
    Ok(response)
}

pub async fn update_profile(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<ProfileBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    super::require_origin(&state, &headers)?;
    let user = crate::auth::current_user(&state, &headers).await?;
    let updated = state.db.update_profile(user.id, &body).await?;
    state
        .db
        .log_event(
            Some(user.id),
            Some(user.id),
            None,
            "update_profile",
            Some(&user.username),
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(Json(json!({ "user": updated })))
}

/// 自己改密码。要先核对当前密码。改完只留下正在用的这个会话。
pub async fn change_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<ChangePasswordBody>,
) -> Result<StatusCode, ApiError> {
    super::require_origin(&state, &headers)?;
    let user = crate::auth::current_user(&state, &headers).await?;
    check_password(&body.new_password).map_err(ApiError::BadRequest)?;
    let limit_key = format!("password:id:{}", user.id);
    if !state.login_limiter.allow(&limit_key) {
        return Err(ApiError::TooMany("尝试次数太多了，请稍后再试".to_string()));
    }
    let Some(row) = state.db.user_by_username(&user.username).await? else {
        return Err(ApiError::NotFound("用户不存在".to_string()));
    };
    if !verify_password_off_thread(
        &state.password_slots,
        &body.current_password,
        &row.password_hash,
    )
    .await
    {
        return Err(ApiError::BadRequest("当前密码不正确".to_string()));
    }
    let hash = hash_password_off_thread(&state.password_slots, &body.new_password).await?;
    let keep = read_cookie(&headers, &state.config.cookie_name).map(|token| hash_token(&token));
    let removed = state
        .db
        .set_password(user.id, &hash, keep.as_deref())
        .await?;
    state.session_hashes.remove_many(&removed);
    state.authz_cache.invalidate_user(user.id);
    state.login_limiter.release(&limit_key);
    state
        .db
        .log_event(
            Some(user.id),
            Some(user.id),
            None,
            "change_password",
            None,
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn register(
    state: &AppState,
    headers: &HeaderMap,
    body: &RegisterBody,
) -> Result<Registered, ApiError> {
    super::require_origin(state, headers)?;
    let username = body.username.trim();
    check_username(username).map_err(ApiError::BadRequest)?;
    check_password(&body.password).map_err(ApiError::BadRequest)?;
    let profile = check_profile(
        body.company.trim(),
        body.title.trim(),
        body.department.trim(),
        body.industry.trim(),
        body.bio.trim(),
        body.email.trim(),
        body.phone.trim(),
    )
    .and_then(|profile| {
        profile.with_commercial_fields(
            body.company_size.trim(),
            body.use_case.trim(),
            body.referral_source.trim(),
        )
    })
    .map_err(ApiError::BadRequest)?;
    let ip = client_ip(headers).unwrap_or_else(|| "unknown".to_string());
    let ip_key = format!("register:ip:{ip}");
    if !state.register_limiter.allow(&ip_key) {
        return Err(ApiError::TooMany("操作太快了，请稍后再试".to_string()));
    }
    if state
        .config
        .register_code
        .as_deref()
        .is_some_and(|expected| !codes_match(body.register_code.trim(), expected))
    {
        let _ = verify_password_off_thread(
            &state.password_slots,
            "timing-equalizer",
            &state.dummy_hash,
        )
        .await;
        log_register_failure(state, &ip, "code").await;
        return Err(ApiError::BadRequest(REGISTER_FAILED.to_string()));
    }
    if state.db.username_reserved(username).await? {
        let _ = verify_password_off_thread(
            &state.password_slots,
            "timing-equalizer",
            &state.dummy_hash,
        )
        .await;
        log_register_failure(state, &ip, "reserved").await;
        return Err(ApiError::BadRequest(REGISTER_FAILED.to_string()));
    }
    let hash = hash_password_off_thread(&state.password_slots, &body.password).await?;
    let token = random_token();
    let token_hash = hash_token(&token);
    let user = match state
        .db
        .register_with_session(
            username,
            &hash,
            &profile,
            &token_hash,
            state.config.session_ttl_seconds,
        )
        .await
    {
        Ok(user) => user,
        Err(error) if matches!(&error, ApiError::Conflict(_)) => {
            log_register_failure(state, &ip, "taken").await;
            return Err(ApiError::BadRequest(REGISTER_FAILED.to_string()));
        }
        Err(error) => return Err(error),
    };
    state.session_hashes.insert(&token_hash);
    if let Err(error) = state
        .db
        .log_event(
            Some(user.id),
            Some(user.id),
            None,
            "register_success",
            Some(username),
            Some(&ip),
        )
        .await
    {
        tracing::warn!(%error, "register_success event");
    }
    Ok(Registered { token, user })
}

async fn log_register_failure(state: &AppState, ip: &str, reason: &str) {
    if let Err(error) = state
        .db
        .log_event(None, None, None, "register_failure", Some(reason), Some(ip))
        .await
    {
        tracing::warn!(%error, "register_failure event");
    }
}

fn codes_match(input: &str, expected: &str) -> bool {
    let left = input.as_bytes();
    let right = expected.as_bytes();
    let mut diff = left.len() ^ right.len();
    for index in 0..left.len().max(right.len()) {
        let left_byte = left.get(index).copied().unwrap_or(0);
        let right_byte = right.get(index).copied().unwrap_or(0);
        diff |= usize::from(left_byte ^ right_byte);
    }
    diff == 0
}
