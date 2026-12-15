use std::collections::HashSet;

use axum::{extract::State, http::HeaderMap, Json};
use serde::Serialize;
use serde_json::json;

use crate::{auth::current_user, domain::AppView, error::AppResult, state::AppState};

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct CatalogApp {
    pub id: i64,
    pub slug: String,
    pub name: String,
    pub path_prefix: String,
    pub granted: bool,
}

/// 普通用户只看到已授权的原型。管理员看到全部，并用 granted 标出自己能否进入。
pub fn visible_apps(is_admin: bool, apps: &[AppView], grant_ids: &[i64]) -> Vec<CatalogApp> {
    let grants: HashSet<i64> = grant_ids.iter().copied().collect();
    apps.iter()
        .filter(|app| is_admin || grants.contains(&app.id))
        .map(|app| CatalogApp {
            id: app.id,
            slug: app.slug.clone(),
            name: app.name.clone(),
            path_prefix: app.path_prefix.clone(),
            granted: grants.contains(&app.id),
        })
        .collect()
}

pub async fn list(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    let user = current_user(&state, &headers).await?;
    let apps = std::sync::Arc::clone(
        &state
            .apps
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner()),
    );
    let grants = state.db.grants_for_user(user.id).await?;
    let visible = visible_apps(user.role == "admin", &apps, &grants);
    Ok(Json(json!({ "apps": visible })))
}

#[cfg(test)]
mod tests {
    use super::visible_apps;
    use crate::domain::AppView;

    fn app(id: i64, slug: &str) -> AppView {
        AppView {
            id,
            slug: slug.to_string(),
            name: slug.to_string(),
            path_prefix: format!("/{slug}/"),
            upstream_host: "127.0.0.1".into(),
            upstream_port: 9000 + id,
        }
    }

    #[test]
    fn user_sees_only_granted_apps_in_original_order() {
        let apps = vec![app(1, "notes"), app(2, "board"), app(3, "archive")];
        let visible = visible_apps(false, &apps, &[3, 1]);
        assert_eq!(
            visible
                .iter()
                .map(|item| (item.id, item.granted))
                .collect::<Vec<_>>(),
            vec![(1, true), (3, true)]
        );
    }

    #[test]
    fn admin_sees_every_app_and_own_grants() {
        let apps = vec![app(1, "notes"), app(2, "board")];
        let visible = visible_apps(true, &apps, &[2]);
        assert_eq!(
            visible
                .iter()
                .map(|item| (item.id, item.granted))
                .collect::<Vec<_>>(),
            vec![(1, false), (2, true)]
        );
    }
}
