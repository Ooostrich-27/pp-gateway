mod account;
mod admin;
pub(crate) mod authz;
mod catalog;
mod insights;
mod login;
mod notes;

use axum::{
    extract::{DefaultBodyLimit, Request},
    http::{HeaderMap, HeaderValue},
    middleware::{self, Next},
    response::Response,
    routing::{delete, get, patch, post},
    Router,
};
use rand::RngCore;
use tracing::Instrument;

use crate::{
    error::{ApiError, AppResult},
    state::AppState,
};

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/ready", get(ready))
        .route("/logout", post(login::logout))
        .route("/internal/authz", get(authz::decide))
        .route("/internal/login-redirect", get(login::login_redirect))
        .route("/api/login", post(login::json))
        .route("/api/auth/register", post(account::register_json))
        .route("/api/auth/profile", patch(account::update_profile))
        .route("/api/auth/password", post(account::change_password))
        .route("/api/me", get(login::me))
        .route("/api/notes", get(notes::list).post(notes::create))
        .route("/api/notes/{id}", delete(notes::delete))
        .route("/api/apps", get(catalog::list))
        .route(
            "/api/admin/users",
            get(admin::list_users).post(admin::create_user),
        )
        .route("/api/admin/users/{id}/status", patch(admin::update_status))
        .route("/api/admin/users/{id}/role", patch(admin::update_role))
        .route(
            "/api/admin/users/{id}/password",
            post(admin::reset_password),
        )
        .route("/api/admin/users/{id}/grants", patch(admin::replace_grants))
        .route("/api/admin/users/{id}", delete(admin::delete_user))
        .route(
            "/api/admin/users/{id}/revoke-sessions",
            post(admin::revoke_sessions),
        )
        .route(
            "/api/admin/apps",
            get(admin::list_apps).post(admin::create_app),
        )
        .route("/api/admin/apps/{id}", delete(admin::delete_app))
        .route(
            "/api/admin/grants",
            get(admin::list_grants)
                .post(admin::grant)
                .delete(admin::revoke_grant),
        )
        .route(
            "/api/admin/events",
            get(admin::list_events).delete(admin::clear_old_events),
        )
        .route("/api/admin/gateway", get(admin::gateway_status))
        .route("/api/admin/insights", get(insights::show))
        .layer(DefaultBodyLimit::max(64 * 1024))
        .layer(middleware::from_fn(request_id))
        .layer(middleware::from_fn(security_headers))
        .with_state(state)
}

async fn request_id(mut request: Request, next: Next) -> Response {
    let incoming = request
        .headers()
        .get("x-request-id")
        .and_then(|value| value.to_str().ok())
        .map(ToOwned::to_owned)
        .filter(|value| {
            !value.is_empty()
                && value.len() <= 64
                && value
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
        });
    let id = incoming.unwrap_or_else(|| {
        let mut bytes = [0u8; 16];
        rand::rngs::OsRng.fill_bytes(&mut bytes);
        hex::encode(bytes)
    });
    if let Ok(value) = HeaderValue::from_str(&id) {
        let _ = request.headers_mut().insert("x-request-id", value);
    }
    let span = tracing::info_span!("request", request_id = %id);
    let mut response = next.run(request).instrument(span).await;
    if let Ok(value) = HeaderValue::from_str(&id) {
        let _ = response.headers_mut().insert("x-request-id", value);
    }
    response
}

async fn security_headers(request: Request, next: Next) -> Response {
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    let _ = headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    let _ = headers.insert(
        "referrer-policy",
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    let _ = headers.insert("cache-control", HeaderValue::from_static("no-store"));
    response
}

async fn health() -> axum::Json<serde_json::Value> {
    axum::Json(serde_json::json!({
        "ok": true,
        "service": "pp-gateway",
        "version": env!("CARGO_PKG_VERSION"),
    }))
}

async fn ready(
    axum::extract::State(state): axum::extract::State<AppState>,
) -> AppResult<axum::Json<serde_json::Value>> {
    state.db.ping().await?;
    let gateway = state
        .gateway
        .read()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone();
    if !gateway.reload_ok {
        return Err(ApiError::Internal(
            gateway
                .last_error
                .unwrap_or_else(|| "数据面还没有一份可用的路由".to_string()),
        ));
    }
    Ok(axum::Json(
        serde_json::json!({ "ok": true, "gateway": gateway }),
    ))
}

pub(crate) fn client_ip(headers: &HeaderMap) -> Option<String> {
    headers
        .get("x-real-ip")
        .and_then(|value| value.to_str().ok())
        .map(ToOwned::to_owned)
}

pub(crate) fn require_origin(state: &AppState, headers: &HeaderMap) -> AppResult<()> {
    let origin = headers
        .get(axum::http::header::ORIGIN)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.trim_end_matches('/'));
    if origin == Some(state.config.public_origin.as_str()) {
        Ok(())
    } else {
        Err(ApiError::Forbidden("请求来源不被允许".to_string()))
    }
}

pub(crate) fn require_positive(id: i64) -> AppResult<()> {
    if id > 0 {
        Ok(())
    } else {
        Err(ApiError::BadRequest("id 必须是正数".to_string()))
    }
}

pub(crate) fn normalize_prefix(raw: &str) -> AppResult<String> {
    crate::domain::normalize_prefix(raw).map_err(ApiError::BadRequest)
}

/// 只接受本站路径。拒绝以双斜杠开头的地址，也拒绝带反斜杠的地址。
pub(crate) fn safe_next_path(from: Option<&str>) -> &str {
    let Some(value) = from.map(str::trim).filter(|value| !value.is_empty()) else {
        return "/";
    };
    if value.starts_with('/')
        && !value.starts_with("//")
        && !value.contains('\\')
        && !value.chars().any(char::is_control)
        && crate::domain::is_safe_path(value)
    {
        value
    } else {
        "/"
    }
}

/// 登录地址上的第一个 `from`。后面如果再出现同名参数，那是应用自己的查询。
/// 跳转本身用 `login_from_value`。这组只给查询拆分的测试用。
#[cfg(test)]
pub(crate) fn return_target(raw_query: Option<&str>) -> String {
    let from = first_query_value(raw_query, "from");
    next_target(from.as_deref(), raw_query)
}

/// 把原始请求收成一个 `from` 参数。百分号序列保持原样，避免 `%26` 被拆成两个参数。
pub(crate) fn login_from_value(original: &str) -> String {
    let original = original.trim();
    let decoded = percent_decode(original);
    let safe = safe_next_path(Some(decoded.trim()));
    if original.is_empty() || (safe == "/" && decoded.trim() != "/") {
        encode_query_component("/")
    } else {
        encode_query_component(original)
    }
}

/// `Location` 只能放 ASCII。已经编码过的字节保持不动，中文等字符编成百分号。
pub(crate) fn ascii_location(path: &str) -> String {
    if path == "/" {
        return "/".to_string();
    }
    if !path.starts_with('/')
        || path.starts_with("//")
        || path.contains('\\')
        || path.chars().any(char::is_control)
    {
        return "/".to_string();
    }
    if path.bytes().all(|byte| (0x21..=0x7e).contains(&byte)) {
        return path.to_string();
    }
    let mut out = String::new();
    for byte in path.bytes() {
        match byte {
            b'/'
            | b'?'
            | b'&'
            | b'='
            | b'%'
            | b'A'..=b'Z'
            | b'a'..=b'z'
            | b'0'..=b'9'
            | b'-'
            | b'.'
            | b'_'
            | b'~' => out.push(byte as char),
            _ => push_percent(&mut out, byte),
        }
    }
    out
}

#[cfg(test)]
fn next_target(from: Option<&str>, raw_query: Option<&str>) -> String {
    let path = safe_next_path(from);
    let Some(raw) = raw_query.map(str::trim).filter(|value| !value.is_empty()) else {
        return path.to_string();
    };
    let mut extra = String::new();
    let mut skipped_from = false;
    for pair in raw.split('&') {
        if pair.is_empty() {
            continue;
        }
        let key = pair.split_once('=').map(|(key, _)| key).unwrap_or(pair);
        if percent_decode(key) == "from" && !skipped_from {
            skipped_from = true;
            continue;
        }
        if !extra.is_empty() {
            extra.push('&');
        }
        extra.push_str(pair);
    }
    if extra.is_empty() {
        return path.to_string();
    }
    let combined = if path.contains('?') {
        format!("{path}&{extra}")
    } else {
        format!("{path}?{extra}")
    };
    if combined.chars().any(char::is_control) || combined.contains('\\') {
        path.to_string()
    } else {
        combined
    }
}

#[cfg(test)]
fn first_query_value(raw_query: Option<&str>, name: &str) -> Option<String> {
    let raw = raw_query?;
    for pair in raw.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
        if percent_decode(key) == name {
            return Some(percent_decode(value));
        }
    }
    None
}

pub(crate) fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if let Some(decoded) = percent_byte(bytes, index) {
            out.push(decoded);
            index += 3;
            continue;
        }
        out.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn encode_query_component(value: &str) -> String {
    let mut out = String::new();
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                out.push(byte as char);
            }
            _ => push_percent(&mut out, byte),
        }
    }
    out
}

fn push_percent(out: &mut String, byte: u8) {
    const HEX: &[u8; 16] = b"0123456789ABCDEF";
    out.push('%');
    out.push(HEX[(byte >> 4) as usize] as char);
    out.push(HEX[(byte & 0x0f) as usize] as char);
}

fn percent_byte(bytes: &[u8], index: usize) -> Option<u8> {
    if bytes.get(index).copied() != Some(b'%') {
        return None;
    }
    let high = from_hex(bytes.get(index + 1).copied()?)?;
    let low = from_hex(bytes.get(index + 2).copied()?)?;
    Some((high << 4) | low)
}

fn from_hex(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::{ascii_location, login_from_value, return_target};

    #[test]
    fn login_redirect_keeps_the_app_query() {
        assert_eq!(
            return_target(Some("from=/app-a/item&id=5&y=2")),
            "/app-a/item?id=5&y=2"
        );
    }

    #[test]
    fn second_from_stays_with_the_app() {
        assert_eq!(
            return_target(Some("from=/app-a/item&id=5&from=detail")),
            "/app-a/item?id=5&from=detail"
        );
    }

    #[test]
    fn login_redirect_stays_on_this_site() {
        assert_eq!(return_target(Some("from=//evil.example&id=1")), "/?id=1");
        assert_eq!(return_target(Some("from=/app-a/%0aset-cookie")), "/");
    }

    #[test]
    fn encoded_return_path_keeps_percent_sequences() {
        let from = login_from_value("/app-a/item?q=a%26b&from=detail");
        assert_eq!(
            return_target(Some(&format!("from={from}"))),
            "/app-a/item?q=a%26b&from=detail"
        );
    }

    #[test]
    fn location_header_encodes_non_ascii() {
        assert_eq!(
            ascii_location("/app-a/\u{4e2d}?q=\u{6587}"),
            "/app-a/%E4%B8%AD?q=%E6%96%87"
        );
        assert_eq!(ascii_location("/app-a/item?q=a%26b"), "/app-a/item?q=a%26b");
    }
}
