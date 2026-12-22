use std::sync::Arc;

use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use serde_json::json;

use crate::{
    auth::{hash_password_off_thread, require_admin},
    db::EventListQuery,
    domain::{
        check_password, check_profile, check_slug, check_upstream, check_username, exact_role,
        first_conflicting_pair, grant_expiry_utc, AppView, CreateAppBody, CreateUserBody,
        GrantBody, ReplaceGrantsBody, ResetPasswordBody, RoleBody, StatusBody,
    },
    error::{ApiError, AppResult},
    state::AppState,
    sync,
};

use super::{client_ip, normalize_prefix, require_origin, require_positive};

const MAX_LIST_LIMIT: u32 = 500;

#[derive(Debug, serde::Deserialize)]
pub struct PageQuery {
    #[serde(default)]
    page: Option<u32>,
    #[serde(default)]
    limit: Option<u32>,
    #[serde(default)]
    q: Option<String>,
    #[serde(default)]
    before_id: Option<i64>,
    #[serde(default)]
    actor_id: Option<i64>,
    #[serde(default)]
    target_user_id: Option<i64>,
    #[serde(default)]
    action: Option<String>,
}

pub async fn list_users(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<PageQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let actor = require_admin(&state, &headers).await?;
    if !state.admin_limiter.allow(&format!("admin:{}", actor.id)) {
        return Err(ApiError::TooMany("操作太快了，请稍后再试".to_string()));
    }
    let page = query.page.unwrap_or(1);
    let limit = query
        .limit
        .unwrap_or(MAX_LIST_LIMIT)
        .clamp(1, MAX_LIST_LIMIT);
    let (users, total) = state.db.list_users(page, limit, query.q.as_deref()).await?;
    Ok(Json(json!({
        "users": users,
        "total": total,
        "page": page.max(1),
        "limit": limit,
    })))
}

pub async fn create_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<CreateUserBody>,
) -> AppResult<Json<serde_json::Value>> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    let username = body.username.trim();
    check_username(username).map_err(ApiError::BadRequest)?;
    check_password(&body.password).map_err(ApiError::BadRequest)?;
    exact_role(&body.role).map_err(ApiError::BadRequest)?;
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
    let hash = hash_password_off_thread(&state.password_slots, &body.password).await?;
    let user = state
        .db
        .create_user(
            actor.id,
            username,
            &hash,
            &body.role,
            &profile,
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(Json(json!({ "user": user })))
}

pub async fn update_status(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
    Json(body): Json<StatusBody>,
) -> AppResult<StatusCode> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    require_positive(id)?;
    if actor.id == id {
        return Err(ApiError::BadRequest("不能修改自己的状态".to_string()));
    }
    let removed = state.db.set_user_active(id, body.active).await?;
    state.session_hashes.remove_many(&removed);
    state.authz_cache.invalidate_user(id);
    state
        .db
        .log_event(
            Some(actor.id),
            Some(id),
            None,
            "set_status",
            Some(&id.to_string()),
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn revoke_sessions(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> AppResult<StatusCode> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    require_positive(id)?;
    if actor.id == id {
        return Err(ApiError::BadRequest("不能吊销自己的会话".to_string()));
    }
    if !state.db.user_exists(id).await? {
        return Err(ApiError::NotFound("用户不存在".to_string()));
    }
    let removed = state.db.delete_user_sessions(id).await?;
    state.session_hashes.remove_many(&removed);
    state.authz_cache.invalidate_user(id);
    state
        .db
        .log_event(
            Some(actor.id),
            Some(id),
            None,
            "revoke_sessions",
            Some(&id.to_string()),
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

/// 用户忘了密码时由管理员重置。对方所有会话一起结束。
pub async fn reset_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
    Json(body): Json<ResetPasswordBody>,
) -> AppResult<StatusCode> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    require_positive(id)?;
    if actor.id == id {
        return Err(ApiError::BadRequest(
            "改自己的密码需要先核对当前密码".to_string(),
        ));
    }
    check_password(&body.password).map_err(ApiError::BadRequest)?;
    let hash = hash_password_off_thread(&state.password_slots, &body.password).await?;
    let removed = state.db.set_password(id, &hash, None).await?;
    state.session_hashes.remove_many(&removed);
    state.authz_cache.invalidate_user(id);
    state
        .db
        .log_event(
            Some(actor.id),
            Some(id),
            None,
            "reset_password",
            None,
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_apps(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers).await?;
    Ok(Json(json!({ "apps": state.db.list_apps().await? })))
}

pub async fn list_grants(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers).await?;
    Ok(Json(json!({ "grants": state.db.list_grants().await? })))
}

pub async fn create_app(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<CreateAppBody>,
) -> AppResult<Json<serde_json::Value>> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    let slug = body.slug.trim();
    let name = body.name.trim();
    if name.is_empty() {
        return Err(ApiError::BadRequest("名称不能为空".to_string()));
    }
    if name.chars().count() > 80 {
        return Err(ApiError::BadRequest("名称最长 80 个字符".to_string()));
    }
    if name.chars().any(char::is_control) {
        return Err(ApiError::BadRequest("名称不能包含控制字符".to_string()));
    }
    check_slug(slug).map_err(ApiError::BadRequest)?;
    let prefix = normalize_prefix(&body.path_prefix)?;
    let host = body
        .upstream_host
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("127.0.0.1");
    let host = check_upstream(
        host,
        body.upstream_port,
        &state.config.reserved_upstream_ports(),
    )
    .map_err(ApiError::BadRequest)?;
    let _apps = state.apps_lock.lock().await;
    let existing = state.db.list_apps().await?;
    let nested = {
        let mut prefixes: Vec<String> =
            existing.iter().map(|app| app.path_prefix.clone()).collect();
        prefixes.push(prefix.clone());
        first_conflicting_pair(&prefixes)
    };
    if nested.is_some() {
        return Err(ApiError::BadRequest(
            "试用路径不能包含另一条已登记的路径".to_string(),
        ));
    }
    // 插入留在事务里。Nginx 接受之后才提交；失败则回滚，内存名单也不改。
    let pending = state
        .db
        .begin_create_app(
            actor.id,
            slug,
            name,
            &prefix,
            &host,
            i64::from(body.upstream_port),
            client_ip(&headers).as_deref(),
        )
        .await?;
    let id = pending.id();
    let mut next = existing;
    next.push(AppView {
        id,
        slug: slug.to_string(),
        name: name.to_string(),
        path_prefix: prefix.clone(),
        upstream_host: host.clone(),
        upstream_port: i64::from(body.upstream_port),
    });
    let status = match publish_accepted(&state, &next).await {
        Ok(status) => status,
        Err(error) => {
            let error = pending.rollback_keeping(error).await;
            log_route(&state, false, Some(error.message())).await;
            restore_routes(&state).await;
            return Err(error);
        }
    };
    if let Err(error) = pending.commit().await {
        restore_routes(&state).await;
        return Err(error);
    }
    remember_apps(&state, next);
    remember_gateway(&state, status);
    log_route(&state, true, None).await;
    Ok(Json(json!({
        "app": {
            "id": id,
            "slug": slug,
            "name": name,
            "path_prefix": prefix,
            "upstream_host": host,
            "upstream_port": body.upstream_port
        }
    })))
}

pub async fn delete_app(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> AppResult<StatusCode> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    require_positive(id)?;
    let _apps = state.apps_lock.lock().await;
    let current = state.db.list_apps().await?;
    if !current.iter().any(|app| app.id == id) {
        return Err(ApiError::NotFound("找不到这个原型".to_string()));
    }
    let remaining: Vec<_> = current.into_iter().filter(|app| app.id != id).collect();
    let status = match publish_accepted(&state, &remaining).await {
        Ok(status) => status,
        Err(error) => {
            log_route(&state, false, Some(error.message())).await;
            restore_routes(&state).await;
            return Err(error);
        }
    };
    if let Err(error) = state
        .db
        .delete_app(actor.id, id, client_ip(&headers).as_deref())
        .await
    {
        restore_routes(&state).await;
        return Err(error);
    }
    remember_apps(&state, remaining);
    remember_gateway(&state, status);
    state.authz_cache.invalidate_app(id);
    log_route(&state, true, None).await;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn gateway_status(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers).await?;
    let gateway = state
        .gateway
        .read()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone();
    Ok(Json(json!({
        "gateway": gateway,
        "authz_ok_cache_seconds": state.config.authz_ok_cache_seconds,
    })))
}

/// 发布一份名单。Nginx 没有接受也算错误。
async fn publish_accepted(state: &AppState, apps: &[AppView]) -> AppResult<sync::GatewayStatus> {
    let status = sync::publish(apps, state.config.nginx_generated_dir.as_deref()).await?;
    if status.reload_ok {
        return Ok(status);
    }
    let message = status
        .last_error
        .unwrap_or_else(|| "Nginx 没有接受新的路由".to_string());
    Err(ApiError::Internal(message))
}

/// 这次改动没有成。按库里的名单再发一次，staging 里就不会留着那份失败的配置：
/// 否则 Nginx 重启后可能把它捡起来，live 和库对不上，`/ready` 也一直报错。
async fn restore_routes(state: &AppState) {
    if let Err(error) = publish_routes(state).await {
        tracing::error!(%error, "restore routes");
    }
}

async fn publish_routes(state: &AppState) -> AppResult<()> {
    let apps = state.db.list_apps().await?;
    let status = sync::publish(&apps, state.config.nginx_generated_dir.as_deref()).await?;
    let ok = status.reload_ok;
    let err = status.last_error.clone();
    remember_gateway(state, status);
    if ok {
        remember_apps(state, apps);
        log_route(state, true, None).await;
        Ok(())
    } else {
        log_route(state, false, err.as_deref()).await;
        Err(ApiError::Internal(
            err.unwrap_or_else(|| "Nginx 没有接受新的路由".to_string()),
        ))
    }
}

fn remember_apps(state: &AppState, apps: Vec<AppView>) {
    *state
        .apps
        .write()
        .unwrap_or_else(|poisoned| poisoned.into_inner()) = Arc::new(apps);
}

fn remember_gateway(state: &AppState, status: sync::GatewayStatus) {
    *state
        .gateway
        .write()
        .unwrap_or_else(|poisoned| poisoned.into_inner()) = status;
}

async fn log_route(state: &AppState, ok: bool, detail: Option<&str>) {
    let action = if ok {
        "route_reload_ok"
    } else {
        "route_reload_fail"
    };
    let _ = state
        .db
        .log_event(None, None, None, action, detail, None)
        .await;
}

pub async fn grant(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<GrantBody>,
) -> AppResult<StatusCode> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    require_positive(body.user_id)?;
    require_positive(body.app_id)?;
    let expires_at = grant_expiry_utc(body.expires_at).map_err(ApiError::BadRequest)?;
    // 归档的原型行还在，外键拦不住。
    if !state.db.app_exists(body.app_id).await? {
        return Err(ApiError::NotFound("找不到这个原型".to_string()));
    }
    state
        .db
        .grant(body.user_id, body.app_id, expires_at.as_deref())
        .await?;
    state.authz_cache.invalidate_pair(body.user_id, body.app_id);
    state
        .db
        .log_event(
            Some(actor.id),
            Some(body.user_id),
            Some(body.app_id),
            "grant",
            None,
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn revoke_grant(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<GrantBody>,
) -> AppResult<StatusCode> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    require_positive(body.user_id)?;
    require_positive(body.app_id)?;
    if !state.db.user_exists(body.user_id).await? {
        return Err(ApiError::NotFound("用户不存在".to_string()));
    }
    if !state.db.app_exists(body.app_id).await? {
        return Err(ApiError::NotFound("找不到这个原型".to_string()));
    }
    state.db.revoke_grant(body.user_id, body.app_id).await?;
    state.authz_cache.invalidate_pair(body.user_id, body.app_id);
    state
        .db
        .log_event(
            Some(actor.id),
            Some(body.user_id),
            Some(body.app_id),
            "revoke_grant",
            None,
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

const EVENT_ACTIONS: &[&str] = &[
    "login_success",
    "login_failure",
    "logout",
    "authz_deny",
    "register_failure",
    "register_success",
    "create_user",
    "update_profile",
    "set_status",
    "set_role",
    "delete_user",
    "revoke_sessions",
    "change_password",
    "reset_password",
    "replace_grants",
    "grant",
    "revoke_grant",
    "create_app",
    "delete_app",
    "prune_events",
    "route_reload_ok",
    "route_reload_fail",
    "authz_allow",
];

pub async fn list_events(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<PageQuery>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers).await?;
    let action = query
        .action
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let action = match action {
        Some(action) if EVENT_ACTIONS.contains(&action) => Some(action),
        Some(_) => return Err(ApiError::BadRequest("未知的事件动作".to_string())),
        None => None,
    };
    let page = query.page.unwrap_or(1);
    let limit = query.limit.unwrap_or(50).clamp(1, MAX_LIST_LIMIT);
    let before_id = query.before_id.filter(|id| *id > 0);
    let (events, total, next_cursor) = state
        .db
        .list_events(EventListQuery {
            page,
            limit,
            before_id,
            actor_id: query.actor_id,
            target_user_id: query.target_user_id,
            action,
        })
        .await?;
    Ok(Json(json!({
        "events": events,
        "total": total,
        "page": page.max(1),
        "limit": limit,
        "next_cursor": next_cursor,
    })))
}

pub async fn clear_old_events(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    let deleted = state.db.prune_old_events().await?;
    if let Err(error) = state
        .db
        .log_event(
            Some(actor.id),
            None,
            None,
            "prune_events",
            Some(&deleted.to_string()),
            client_ip(&headers).as_deref(),
        )
        .await
    {
        tracing::warn!(%error, "prune_events event");
    }
    Ok(Json(json!({ "deleted": deleted })))
}

pub async fn update_role(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
    Json(body): Json<RoleBody>,
) -> AppResult<StatusCode> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    require_positive(id)?;
    exact_role(&body.role).map_err(ApiError::BadRequest)?;
    if actor.id == id && body.role != "admin" {
        return Err(ApiError::BadRequest("不能取消自己的管理员角色".to_string()));
    }
    state.db.set_role(id, &body.role).await?;
    state.authz_cache.invalidate_user(id);
    state
        .db
        .log_event(
            Some(actor.id),
            Some(id),
            None,
            "set_role",
            Some(&body.role),
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn replace_grants(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
    Json(body): Json<ReplaceGrantsBody>,
) -> AppResult<StatusCode> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    require_positive(id)?;
    let Some(requested) = body.app_ids else {
        return Err(ApiError::BadRequest("缺少 app_ids".to_string()));
    };
    let mut app_ids = Vec::new();
    for app_id in requested {
        require_positive(app_id)?;
        if !app_ids.contains(&app_id) {
            app_ids.push(app_id);
        }
    }
    state.db.replace_grants(id, &app_ids).await?;
    state.authz_cache.invalidate_user(id);
    state
        .db
        .log_event(
            Some(actor.id),
            Some(id),
            None,
            "replace_grants",
            Some(&app_ids.len().to_string()),
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn delete_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> AppResult<StatusCode> {
    let actor = require_admin(&state, &headers).await?;
    require_origin(&state, &headers)?;
    require_positive(id)?;
    if actor.id == id {
        return Err(ApiError::BadRequest("不能删除自己".to_string()));
    }
    let removed = state.db.set_user_active(id, false).await?;
    state.session_hashes.remove_many(&removed);
    state.authz_cache.invalidate_user(id);
    state
        .db
        .log_event(
            Some(actor.id),
            Some(id),
            None,
            "delete_user",
            Some(&id.to_string()),
            client_ip(&headers).as_deref(),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}
