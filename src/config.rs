use std::{env, path::PathBuf};

#[derive(Clone, Debug)]
pub struct Config {
    pub bind_host: String,
    pub port: u16,
    pub nginx_listen_port: u16,
    pub db_host: String,
    pub db_port: u16,
    pub db_user: String,
    pub db_password: String,
    pub db_name: String,
    pub db_pool_size: u32,
    pub db_ssl: bool,
    pub db_ssl_ca_file: Option<String>,
    pub cookie_name: String,
    pub cookie_path: String,
    pub cookie_secure: bool,
    pub session_ttl_seconds: u64,
    pub public_origin: String,
    pub internal_auth_token: String,
    pub login_rate_limit: u32,
    pub register_rate_limit: u32,
    pub admin_rate_limit: u32,
    pub register_code: Option<String>,
    pub nginx_generated_dir: Option<PathBuf>,
    pub authz_ok_cache_seconds: u32,
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let db_password = required("DB_PASSWORD")?;
        reject_placeholder("DB_PASSWORD", &db_password)?;
        let internal_auth_token = required("INTERNAL_AUTH_TOKEN")?;
        if internal_auth_token.len() < 16 {
            return Err("INTERNAL_AUTH_TOKEN 至少 16 个字符".to_string());
        }
        reject_placeholder("INTERNAL_AUTH_TOKEN", &internal_auth_token)?;

        let public_origin = env_string("PUBLIC_ORIGIN", "http://127.0.0.1")
            .trim_end_matches('/')
            .to_string();

        let generated = env::var("NGINX_GENERATED_DIR")
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .map(PathBuf::from);

        Ok(Self {
            bind_host: env_string("BIND_HOST", "127.0.0.1"),
            port: parse("PORT", 3001)?,
            nginx_listen_port: parse("NGINX_LISTEN_PORT", 8080)?,
            db_host: required("DB_HOST")?,
            db_port: parse("DB_PORT", 3306)?,
            db_user: required("DB_USER")?,
            db_password,
            db_name: required("DB_NAME")?,
            db_pool_size: parse("DB_POOL_SIZE", 3)?,
            db_ssl: env_bool("DB_SSL", false)?,
            db_ssl_ca_file: env::var("DB_SSL_CA_FILE")
                .ok()
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty()),
            cookie_name: env_string("COOKIE_NAME", "pp_session"),
            cookie_path: env_string("COOKIE_PATH", "/"),
            cookie_secure: match env::var("COOKIE_SECURE") {
                Ok(value) if !value.trim().is_empty() => env_bool("COOKIE_SECURE", false)?,
                _ => public_origin.starts_with("https://"),
            },
            session_ttl_seconds: {
                let ttl = parse("SESSION_TTL_SECONDS", 604_800)?;
                check_session_ttl(ttl)?;
                ttl
            },
            public_origin,
            internal_auth_token,
            login_rate_limit: parse("LOGIN_RATE_LIMIT", 10)?,
            register_rate_limit: parse("REGISTER_RATE_LIMIT", 5)?,
            admin_rate_limit: parse("ADMIN_RATE_LIMIT", 30)?,
            register_code: optional_register_code()?,
            nginx_generated_dir: generated,
            authz_ok_cache_seconds: capped_authz_cache_seconds(parse(
                "AUTHZ_OK_CACHE_SECONDS",
                1,
            )?)?,
        })
    }

    pub fn reserved_upstream_ports(&self) -> Vec<u16> {
        vec![self.port, self.nginx_listen_port]
    }
}

// 放行缓存最多 5 秒。再长的话，刚收回的试用仍会被放行。
fn capped_authz_cache_seconds(seconds: u32) -> Result<u32, String> {
    if seconds > 5 {
        return Err("AUTHZ_OK_CACHE_SECONDS 不能大于 5".to_string());
    }
    Ok(seconds)
}

fn check_session_ttl(ttl: u64) -> Result<(), String> {
    const TIMESTAMP_MAX: u64 = 2_147_483_647;
    if ttl == 0 {
        return Err("SESSION_TTL_SECONDS 必须大于 0".to_string());
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs())
        .unwrap_or(0);
    if now.saturating_add(ttl) > TIMESTAMP_MAX {
        return Err(
            "SESSION_TTL_SECONDS 会使会话超过 MySQL TIMESTAMP 上限（2038-01-19）".to_string(),
        );
    }
    Ok(())
}

fn required(name: &str) -> Result<String, String> {
    let value = env::var(name).map_err(|_| format!("缺少环境变量：{name}（参考 .env.example）"))?;
    let value = value.trim().to_string();
    if value.is_empty() {
        return Err(format!("{name} 不能为空"));
    }
    Ok(value)
}

fn reject_placeholder(name: &str, value: &str) -> Result<(), String> {
    let lowered = value.to_ascii_lowercase();
    if lowered.contains("replace-with")
        || lowered.contains("replace-me")
        || lowered.contains("changeme")
        || lowered.contains("example")
    {
        return Err(format!("{name} 仍是示例占位值，请换成真实值"));
    }
    Ok(())
}

fn optional_register_code() -> Result<Option<String>, String> {
    let Ok(value) = env::var("REGISTER_CODE") else {
        return Ok(None);
    };
    let value = value.trim().to_string();
    if value.is_empty() {
        return Ok(None);
    }
    if value.chars().count() < 12 {
        return Err("REGISTER_CODE 至少 12 个字符".to_string());
    }
    reject_placeholder("REGISTER_CODE", &value)?;
    Ok(Some(value))
}

fn env_string(key: &str, default: &str) -> String {
    env::var(key)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| default.to_string())
}

fn parse<T: std::str::FromStr>(key: &str, default: T) -> Result<T, String> {
    match env::var(key) {
        Ok(value) if !value.trim().is_empty() => {
            value.trim().parse().map_err(|_| format!("{key} 无法解析"))
        }
        _ => Ok(default),
    }
}

fn env_bool(key: &str, default: bool) -> Result<bool, String> {
    match env::var(key) {
        Ok(value) => match value.trim().to_ascii_lowercase().as_str() {
            "1" | "true" | "yes" | "on" => Ok(true),
            "0" | "false" | "no" | "off" => Ok(false),
            _ => Err(format!("{key} 必须是 true/false")),
        },
        Err(_) => Ok(default),
    }
}

#[cfg(test)]
mod tests {
    use super::capped_authz_cache_seconds;

    #[test]
    fn authz_cache_caps_at_five_seconds() {
        assert_eq!(capped_authz_cache_seconds(0).unwrap(), 0);
        assert_eq!(capped_authz_cache_seconds(1).unwrap(), 1);
        assert_eq!(capped_authz_cache_seconds(5).unwrap(), 5);
        assert!(capped_authz_cache_seconds(6).is_err());
        assert!(capped_authz_cache_seconds(60).is_err());
    }
}
