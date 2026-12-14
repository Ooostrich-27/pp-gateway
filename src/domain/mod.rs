mod prefix;
mod utc;

pub use prefix::{
    first_conflicting_pair, is_safe_path, normalize_prefix, one_segment_prefix, prefix_covers,
    prefixes_conflict, request_path, reserved_segment, same_prefix,
};
pub use utc::{grant_expiry_utc, utc_datetime_to_unix};

use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Clone)]
pub struct Profile {
    pub company: String,
    pub title: String,
    pub department: String,
    pub industry: String,
    pub bio: String,
    pub email: String,
    pub phone: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct UserView {
    pub id: i64,
    pub username: String,
    pub company: String,
    pub title: String,
    pub department: String,
    pub industry: String,
    pub bio: String,
    pub email: String,
    pub phone: String,
    pub role: String,
    pub active: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, FromRow)]
pub struct UserRow {
    pub id: i64,
    pub username: String,
    pub company: String,
    pub title: String,
    pub department: String,
    pub industry: String,
    pub bio: String,
    pub email: String,
    pub phone: String,
    pub role: String,
    pub active: bool,
    pub password_hash: String,
    pub created_at: i64,
}

impl UserRow {
    pub fn view(&self) -> UserView {
        UserView {
            id: self.id,
            username: self.username.clone(),
            company: self.company.clone(),
            title: self.title.clone(),
            department: self.department.clone(),
            industry: self.industry.clone(),
            bio: self.bio.clone(),
            email: self.email.clone(),
            phone: self.phone.clone(),
            role: self.role.clone(),
            active: self.active,
            created_at: self.created_at,
        }
    }
}

#[derive(Debug, Clone, FromRow)]
pub struct SessionAccess {
    pub id: i64,
    #[allow(dead_code)]
    pub username: String,
    pub role: String,
    /// 这一行授权在不在。管理员不看它。
    pub has_grant: i64,
    /// `YYYY-MM-DD HH:MM:SS`，UTC。NULL 表示不过期。读不出来不能当成不过期。
    pub expires_at: Option<String>,
    /// 非管理员还要这一位是 1：未到期，或 `expires_at` 为 NULL。
    pub open_grant: i64,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct AppView {
    pub id: i64,
    pub slug: String,
    pub name: String,
    pub path_prefix: String,
    pub upstream_host: String,
    pub upstream_port: i64,
}

pub fn match_app_list<'a>(apps: &'a [AppView], original_uri: &str) -> Option<&'a AppView> {
    let path = request_path(original_uri)?;
    apps.iter()
        .filter(|app| prefix_covers(&app.path_prefix, path))
        .max_by_key(|app| app.path_prefix.len())
}

#[derive(Debug, Deserialize)]
pub struct LoginBody {
    pub username: String,
    pub password: String,
    #[serde(default)]
    pub from: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateUserBody {
    pub username: String,
    pub password: String,
    #[serde(default = "user_role")]
    pub role: String,
    #[serde(default)]
    pub company: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub department: String,
    #[serde(default)]
    pub industry: String,
    #[serde(default)]
    pub bio: String,
    pub email: String,
    pub phone: String,
}

fn user_role() -> String {
    "user".to_string()
}

#[derive(Debug, Deserialize)]
pub struct CreateAppBody {
    pub slug: String,
    pub name: String,
    pub path_prefix: String,
    #[serde(default)]
    pub upstream_host: Option<String>,
    pub upstream_port: u16,
}

#[derive(Debug, Deserialize)]
pub struct GrantBody {
    pub user_id: i64,
    pub app_id: i64,
    /// Unix 秒。省略或 null 表示不过期。
    #[serde(default)]
    pub expires_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GrantView {
    pub user_id: i64,
    pub app_id: i64,
    pub expires_at: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct StatusBody {
    pub active: bool,
}

pub fn exact_role(role: &str) -> Result<(), String> {
    if role == "user" || role == "admin" {
        Ok(())
    } else {
        Err("角色不合法".to_string())
    }
}

pub fn check_username(username: &str) -> Result<(), String> {
    let len = username.chars().count();
    if !(2..=40).contains(&len) {
        return Err("用户名需要 2–40 个字符".to_string());
    }
    if username.chars().any(banned_username_char) {
        return Err("用户名不能包含空白、控制字符或不可见格式字符".to_string());
    }
    Ok(())
}

fn banned_username_char(ch: char) -> bool {
    ch.is_whitespace()
        || ch.is_control()
        || matches!(
            ch,
            '\u{00AD}'
                | '\u{061C}'
                | '\u{200B}'..='\u{200F}'
                | '\u{202A}'..='\u{202E}'
                | '\u{2060}'..='\u{2064}'
                | '\u{2066}'..='\u{206F}'
                | '\u{FEFF}'
                | '\u{FFF9}'..='\u{FFFB}'
        )
}

pub fn check_password(password: &str) -> Result<(), String> {
    let len = password.chars().count();
    if len < 8 {
        return Err("密码至少要 8 位".to_string());
    }
    if len > 128 {
        return Err("密码最多 128 位".to_string());
    }
    Ok(())
}

pub fn check_email(email: &str) -> Result<String, String> {
    let email = email.trim().to_ascii_lowercase();
    if email.len() > 254
        || email
            .chars()
            .any(|ch| ch.is_control() || ch.is_whitespace())
    {
        return Err("邮箱格式不正确".to_string());
    }
    let Some((local, domain)) = email.split_once('@') else {
        return Err("邮箱格式不正确".to_string());
    };
    if local.is_empty()
        || domain.is_empty()
        || domain.starts_with('.')
        || domain.ends_with('.')
        || !domain.contains('.')
        || email.matches('@').count() != 1
        || !email.is_ascii()
    {
        return Err("邮箱格式不正确".to_string());
    }
    Ok(email)
}

pub fn check_phone(phone: &str) -> Result<String, String> {
    let phone = phone.trim();
    if phone.len() == 11
        && phone.starts_with('1')
        && phone.bytes().all(|byte| byte.is_ascii_digit())
    {
        Ok(phone.to_string())
    } else {
        Err("手机号需要是 11 位、以 1 开头的数字".to_string())
    }
}

pub fn check_profile(
    company: &str,
    title: &str,
    department: &str,
    industry: &str,
    bio: &str,
    email: &str,
    phone: &str,
) -> Result<Profile, String> {
    let limits = [
        ("公司", company, 120),
        ("职位", title, 80),
        ("部门", department, 80),
        ("行业", industry, 80),
        ("简介", bio, 200),
    ];
    for (label, value, limit) in limits {
        if value.chars().count() > limit {
            return Err(format!("{label}最多 {limit} 个字符"));
        }
        if value.chars().any(char::is_control) {
            return Err(format!("{label}不能包含控制字符"));
        }
    }
    if company.is_empty() {
        return Err("请填写您就职的公司".to_string());
    }
    if title.is_empty() {
        return Err("请选择或填写您的职位".to_string());
    }
    Ok(Profile {
        company: company.to_string(),
        title: title.to_string(),
        department: department.to_string(),
        industry: industry.to_string(),
        bio: bio.to_string(),
        email: check_email(email)?,
        phone: check_phone(phone)?,
    })
}

pub fn check_slug(slug: &str) -> Result<(), String> {
    if slug.is_empty() {
        return Err("slug 不能为空".to_string());
    }
    if slug.chars().count() > 64 {
        return Err("slug 最长 64 个字符".to_string());
    }
    if !slug.chars().all(|ch| ch.is_ascii_graphic()) {
        return Err("slug 只能使用数字、字母和可见的英文符号".to_string());
    }
    Ok(())
}

pub fn check_upstream(host: &str, port: u16, reserved_ports: &[u16]) -> Result<String, String> {
    if host != "127.0.0.1" {
        return Err("上游主机目前只允许 127.0.0.1".to_string());
    }
    if port == 0 {
        return Err("上游端口不合法".to_string());
    }
    if reserved_ports.contains(&port) {
        return Err("上游端口不能占用网关自己的端口".to_string());
    }
    Ok(host.to_string())
}

#[derive(Debug, Deserialize)]
pub struct ProfileBody {
    pub company: Option<String>,
    pub title: Option<String>,
    pub department: Option<String>,
    pub industry: Option<String>,
    pub bio: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct RegisterBody {
    pub username: String,
    pub password: String,
    #[serde(default)]
    pub company: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub department: String,
    #[serde(default)]
    pub industry: String,
    #[serde(default)]
    pub bio: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub register_code: String,
    #[serde(default)]
    pub from: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ReplaceGrantsBody {
    pub app_ids: Option<Vec<i64>>,
}

#[derive(Debug, Deserialize)]
pub struct RoleBody {
    pub role: String,
}

#[derive(Debug, Deserialize)]
pub struct NoteBody {
    pub content: String,
    #[serde(default)]
    pub app_id: Option<i64>,
}

#[cfg(test)]
mod tests {
    use super::check_upstream;

    #[test]
    fn upstream_is_loopback_and_not_reserved() {
        assert!(check_upstream("127.0.0.1", 9001, &[3001, 8080]).is_ok());
        assert!(check_upstream("8.8.8.8", 9001, &[]).is_err());
        assert!(check_upstream("127.0.0.1", 0, &[]).is_err());
        assert!(check_upstream("127.0.0.1", 3001, &[3001, 8080]).is_err());
        assert!(check_upstream("127.0.0.1", 8080, &[3001, 8080]).is_err());
    }
}
