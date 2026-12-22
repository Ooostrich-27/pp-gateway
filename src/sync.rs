//! 把已登记原型写成 Nginx 片段。失败时不改 live。

use std::{
    path::Path,
    time::{Instant, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use tokio::time::{sleep, Duration};

use crate::{
    domain::AppView,
    error::{internal, ApiError, AppResult},
    nginxgen,
};

#[derive(Clone, Debug, Default, Serialize)]
pub struct GatewayStatus {
    pub conf_hash: String,
    pub app_count: usize,
    pub last_ok_at: Option<i64>,
    pub last_error: Option<String>,
    pub reload_ok: bool,
}

pub async fn publish(apps: &[AppView], generated_dir: Option<&Path>) -> AppResult<GatewayStatus> {
    publish_with_timeout(apps, generated_dir, Duration::from_secs(10)).await
}

pub async fn publish_with_timeout(
    apps: &[AppView],
    generated_dir: Option<&Path>,
    timeout: Duration,
) -> AppResult<GatewayStatus> {
    let prefixes: Vec<String> = apps.iter().map(|app| app.path_prefix.clone()).collect();
    if let Some((left, right)) = crate::domain::first_conflicting_pair(&prefixes) {
        return Err(ApiError::BadRequest(format!(
            "试用路径不能互相包含：{left} 与 {right}"
        )));
    }
    let upstreams = nginxgen::upstreams_conf(apps).map_err(ApiError::BadRequest)?;
    let locations = nginxgen::locations_conf(apps).map_err(ApiError::BadRequest)?;
    let hash = nginxgen::conf_hash(&upstreams, &locations);
    let now = now_secs();

    let Some(root) = generated_dir else {
        return Ok(GatewayStatus {
            conf_hash: hash,
            app_count: apps.len(),
            last_ok_at: Some(now),
            last_error: None,
            reload_ok: true,
        });
    };

    let staging = root.join("staging");
    tokio::fs::create_dir_all(&staging)
        .await
        .map_err(internal)?;
    // 入口脚本与这里都尝试将 staging 设为 0777；这里失败只记 debug 并继续。
    share_dir(&staging);
    write_atomic(&staging.join("upstreams.conf"), &upstreams).await?;
    write_atomic(&staging.join("locations.conf"), &locations).await?;
    // 同一份配置可以发布多次。带上序号，才不会把上一次的失败当成这一次的结果。
    let attempt = attempt_id();
    let ready = serde_json::json!({
        "generation": hash,
        "attempt": attempt,
        "app_count": apps.len(),
        "written_at": now,
    });
    write_atomic(
        &staging.join("READY.json"),
        &serde_json::to_string_pretty(&ready).map_err(internal)?,
    )
    .await?;

    match wait_status(root, &hash, &attempt, timeout).await {
        Ok(()) => Ok(GatewayStatus {
            conf_hash: hash,
            app_count: apps.len(),
            last_ok_at: Some(now),
            last_error: None,
            reload_ok: true,
        }),
        Err(message) => Ok(GatewayStatus {
            conf_hash: hash,
            app_count: apps.len(),
            last_ok_at: None,
            last_error: Some(message),
            reload_ok: false,
        }),
    }
}

async fn wait_status(
    root: &Path,
    generation: &str,
    attempt: &str,
    timeout: Duration,
) -> Result<(), String> {
    let path = root.join("status.json");
    let deadline = Instant::now() + timeout;
    let mut polls: u32 = 0;
    loop {
        if let Ok(bytes) = tokio::fs::read(&path).await {
            if let Ok(value) = serde_json::from_slice::<serde_json::Value>(&bytes) {
                let got = value.get("generation").and_then(|item| item.as_str());
                let ok = value.get("ok").and_then(|item| item.as_bool());
                let got_attempt = value.get("attempt").and_then(|item| item.as_str());
                if got == Some(generation) && got_attempt == Some(attempt) {
                    return if ok == Some(true) {
                        Ok(())
                    } else {
                        Err(value
                            .get("error")
                            .and_then(|item| item.as_str())
                            .unwrap_or("Nginx 没有接受这份配置")
                            .to_string())
                    };
                }
            }
        }
        let now = Instant::now();
        if now >= deadline {
            break;
        }
        let step = match polls {
            0..=7 => Duration::from_millis(25),
            8..=15 => Duration::from_millis(50),
            16..=25 => Duration::from_millis(100),
            _ => Duration::from_millis(200),
        };
        polls = polls.saturating_add(1);
        sleep(step.min(deadline - now)).await;
    }
    Err("等 Nginx 重载超时。本机开发可以不设 Nginx 配置目录。".to_string())
}

async fn write_atomic(path: &Path, body: &str) -> AppResult<()> {
    let tmp = path.with_extension("tmp");
    tokio::fs::write(&tmp, body).await.map_err(internal)?;
    // 冒烟在宿主上改写 staging。文件属主是容器用户，要做成任何人可写。
    share_file(&tmp)?;
    tokio::fs::rename(&tmp, path).await.map_err(internal)?;
    Ok(())
}

fn share_dir(path: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        match std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o777)) {
            Ok(()) => {}
            Err(error) => tracing::debug!(%error, "staging 目录权限未改"),
        }
    }
    #[cfg(not(unix))]
    {
        let _ = path;
    }
}

fn share_file(path: &Path) -> AppResult<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o666)).map_err(internal)?;
    }
    #[cfg(not(unix))]
    {
        let _ = path;
    }
    Ok(())
}

fn attempt_id() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_nanos().to_string())
        .unwrap_or_else(|_| "0".to_string())
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs() as i64)
        .unwrap_or(0)
}
