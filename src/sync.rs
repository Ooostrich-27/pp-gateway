//! 把已登记原型写成 Nginx 片段。失败时不改 live。

use std::{
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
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
    write_atomic(&staging.join("upstreams.conf"), &upstreams).await?;
    write_atomic(&staging.join("locations.conf"), &locations).await?;
    let ready = serde_json::json!({
        "generation": hash,
        "app_count": apps.len(),
        "written_at": now,
    });
    write_atomic(
        &staging.join("READY.json"),
        &serde_json::to_string_pretty(&ready).map_err(internal)?,
    )
    .await?;

    match wait_status(root, &hash).await {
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

async fn wait_status(root: &Path, generation: &str) -> Result<(), String> {
    let path = root.join("status.json");
    for _ in 0..50 {
        if let Ok(bytes) = tokio::fs::read(&path).await {
            if let Ok(value) = serde_json::from_slice::<serde_json::Value>(&bytes) {
                let got = value.get("generation").and_then(|item| item.as_str());
                let ok = value.get("ok").and_then(|item| item.as_bool());
                if got == Some(generation) {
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
        sleep(Duration::from_millis(200)).await;
    }
    Err("等 Nginx 重载超时。本机开发可以不设 NGINX_GENERATED_DIR。".to_string())
}

async fn write_atomic(path: &Path, body: &str) -> AppResult<()> {
    let tmp = path.with_extension("tmp");
    tokio::fs::write(&tmp, body).await.map_err(internal)?;
    tokio::fs::rename(&tmp, path).await.map_err(internal)?;
    Ok(())
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs() as i64)
        .unwrap_or(0)
}
