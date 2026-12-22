use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use serde_json::json;

use crate::{
    domain::{check_note_category, NoteBody},
    error::{ApiError, AppResult},
    state::AppState,
};

use super::{require_origin, require_positive};

pub async fn list(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    let user = crate::auth::current_user(&state, &headers).await?;
    let notes = state.db.list_notes(user.id).await?;
    Ok(Json(json!({ "notes": notes })))
}

pub async fn create(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<NoteBody>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    require_origin(&state, &headers)?;
    let user = crate::auth::current_user(&state, &headers).await?;
    let content = body.content.trim();
    if content.is_empty() {
        return Err(ApiError::BadRequest("请先写点内容".to_string()));
    }
    if content.chars().count() > 2000 {
        return Err(ApiError::BadRequest("留言最多写 2000 个字".to_string()));
    }
    let category = check_note_category(&body.category).map_err(ApiError::BadRequest)?;
    if let Some(app_id) = body.app_id {
        require_positive(app_id)?;
        if !state.db.app_exists(app_id).await? {
            return Err(ApiError::NotFound("找不到这个原型".to_string()));
        }
        let grants = state.db.grants_for_user(user.id).await?;
        if user.role != "admin" && !grants.contains(&app_id) {
            return Err(ApiError::Forbidden("你还没有开通这个原型".to_string()));
        }
    }
    let note = state
        .db
        .create_note(user.id, content, body.app_id, category)
        .await?;
    Ok((StatusCode::CREATED, Json(json!({ "note": note }))))
}

pub async fn delete(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> AppResult<StatusCode> {
    require_origin(&state, &headers)?;
    require_positive(id)?;
    let user = crate::auth::current_user(&state, &headers).await?;
    state.db.delete_note(user.id, id).await?;
    Ok(StatusCode::NO_CONTENT)
}
