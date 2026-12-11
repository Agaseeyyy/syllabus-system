use llm_router::config::{default_config_path, Config};
use llm_router::start_server;
use std::process::ExitCode;

#[tokio::main(flavor = "multi_thread")]
async fn main() -> ExitCode {
    let mut config_path = default_config_path();
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--config" => match args.next() {
                Some(p) => config_path = llm_router::config::expand_tilde(&p),
                None => {
                    eprintln!("llm-router: --config needs a path");
                    return ExitCode::from(2);
                }
            },
            "--help" | "-h" => {
                println!("Usage: llm-router [--config PATH]");
                println!("Config default: ~/.config/llm-router/config.toml (or $ROUTER_CONFIG)");
                println!("Env: ROUTER_PORT, ROUTER_TOKEN");
                return ExitCode::SUCCESS;
            }
            other => {
                eprintln!("llm-router: unknown argument {other} (try --help)");
                return ExitCode::from(2);
            }
        }
    }

    let config = match Config::from_toml_file(&config_path) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("llm-router: {e}");
            return ExitCode::from(2);
        }
    };
    let resolved = match config.resolved() {
        Ok(r) => r,
        Err(e) => {
            eprintln!("llm-router: {e}");
            return ExitCode::from(2);
        }
    };
    let upstream_count = resolved.upstreams.len();
    let bind = resolved.bind;
    let port = resolved.port;
    let log_path = resolved.log_path.clone();
    let (addr, mut handle) = match start_server(resolved).await {
        Ok(v) => v,
        Err(e) => {
            eprintln!("llm-router: cannot bind {bind}:{port}: {e}");
            return ExitCode::from(1);
        }
    };
    println!(
        "llm-router listening on http://{}:{}/v1 ({} upstream(s)), log: {}",
        addr.ip(),
        addr.port(),
        upstream_count,
        log_path.display()
    );

    #[cfg(unix)]
    {
        let mut sigterm = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("install SIGTERM handler");
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {}
            _ = sigterm.recv() => {}
            _ = async {
                if let Some(task) = handle.task_mut() {
                    let _ = task.await;
                }
            } => {
                return ExitCode::SUCCESS;
            }
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
    println!("llm-router: shutdown signal received, draining");
    handle.wait().await;
    ExitCode::SUCCESS
}
