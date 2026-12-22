use pp_gateway::{app_state, load_config, open_db, spawn_maintenance};
use tokio::net::TcpListener;
use tower_http::trace::TraceLayer;
use tracing_subscriber::EnvFilter;

fn main() {
    let mut args = std::env::args().skip(1);
    match args.next().as_deref() {
        Some("healthcheck") => healthcheck(),
        Some("bootstrap-admin") => bootstrap_admin(&mut args),
        Some(other) => {
            eprintln!("未知子命令：{other}");
            std::process::exit(1);
        }
        None => {
            if let Err(error) = serve() {
                eprintln!("{error}");
                std::process::exit(1);
            }
        }
    }
}

fn block_on<F: std::future::Future>(future: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("tokio")
        .block_on(future)
}

fn healthcheck() -> ! {
    let config = config_or_exit();
    match block_on(async {
        let db = open_db(&config).await?;
        db.ping().await
    }) {
        Ok(()) => std::process::exit(0),
        Err(error) => {
            eprintln!("{}", error.message());
            std::process::exit(1);
        }
    }
}

fn bootstrap_admin(args: &mut impl Iterator<Item = String>) -> ! {
    let usage = "用法：BOOTSTRAP_ADMIN_PASSWORD=... BOOTSTRAP_ADMIN_EMAIL=... BOOTSTRAP_ADMIN_PHONE=... pp-gateway bootstrap-admin <用户名> [--force]";
    let Some(username) = args.next() else {
        eprintln!("{usage}");
        std::process::exit(1);
    };
    let force = match args.next().as_deref() {
        None => false,
        Some("--force") => true,
        Some(_) => {
            eprintln!("{usage}");
            std::process::exit(1);
        }
    };
    let password = std::env::var("BOOTSTRAP_ADMIN_PASSWORD").unwrap_or_default();
    let username = username.trim();
    if let Err(message) = pp_gateway::domain::check_username(username) {
        eprintln!("{message}");
        std::process::exit(1);
    }
    if let Err(message) = pp_gateway::domain::check_password(&password) {
        eprintln!("{message}");
        std::process::exit(1);
    }
    let email = std::env::var("BOOTSTRAP_ADMIN_EMAIL").unwrap_or_default();
    let phone = std::env::var("BOOTSTRAP_ADMIN_PHONE").unwrap_or_default();
    let profile = match pp_gateway::domain::check_profile(
        "pp-gateway",
        "管理员",
        "",
        "",
        "",
        email.trim(),
        phone.trim(),
    ) {
        Ok(profile) => profile,
        Err(message) => {
            eprintln!("{message}");
            std::process::exit(1);
        }
    };
    let config = config_or_exit();
    let hash = match pp_gateway::auth::hash_password(&password) {
        Ok(hash) => hash,
        Err(error) => {
            eprintln!("{}", error.message());
            std::process::exit(1);
        }
    };
    if let Err(error) = block_on(async {
        let db = open_db(&config).await?;
        db.bootstrap_admin(username, &hash, &profile, force).await
    }) {
        eprintln!("{}", error.message());
        std::process::exit(1);
    }
    println!("管理员已写入：{username}");
    std::process::exit(0);
}

#[tokio::main(worker_threads = 2)]
async fn serve() -> Result<(), Box<dyn std::error::Error>> {
    let config = config_or_exit();
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let bind_host = config.bind_host.clone();
    let port = config.port;
    let db = open_db(&config)
        .await
        .map_err(|error| error.message().to_string())?;
    let state = app_state(config, db)
        .await
        .map_err(|error| error.message().to_string())?;
    let app = pp_gateway::http::router(state.clone()).layer(TraceLayer::new_for_http());

    let listener = TcpListener::bind((bind_host.as_str(), port)).await?;
    spawn_maintenance(&state);
    tracing::info!(%bind_host, port, "pp-gateway listening");
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    state.flush_usage().await;
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    {
        let mut terminate =
            match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
                Ok(signal) => signal,
                Err(error) => {
                    tracing::warn!(%error, "SIGTERM");
                    ctrl_c.await;
                    tracing::info!("pp-gateway shutting down");
                    return;
                }
            };
        tokio::select! {
            _ = ctrl_c => {}
            _ = terminate.recv() => {}
        }
    }
    #[cfg(not(unix))]
    {
        ctrl_c.await;
    }
    tracing::info!("pp-gateway shutting down");
}

fn config_or_exit() -> pp_gateway::config::Config {
    match load_config() {
        Ok(config) => config,
        Err(message) => {
            eprintln!("{message}");
            std::process::exit(1);
        }
    }
}
