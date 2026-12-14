use axum::{extract::State, http::HeaderMap, Json};

use crate::{auth::require_admin, error::AppResult, state::AppState};

pub async fn show(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers).await?;
    let insights = state.db.insights().await?;
    Ok(Json(insights))
}
