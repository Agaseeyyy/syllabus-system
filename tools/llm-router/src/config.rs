use serde::Deserialize;
use std::collections::HashMap;
use std::net::IpAddr;
use std::path::PathBuf;

pub const DEFAULT_PORT: u16 = 18765;
pub const DEFAULT_MAX_BODY_BYTES: usize = 32 * 1024 * 1024;
pub const DEFAULT_FIRST_BYTE_TIMEOUT_MS: u64 = 30_000;
pub const DEFAULT_MAX_CONCURRENT: usize = 32;

/// `api_key_command` ported from the Node router. Accepts both the TOML
/// shell-string form documented for this service and the Node config's
/// argv-array form, so existing configs keep working either way.
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(untagged)]
pub enum ApiKeyCommand {
    Shell(String),
    Argv(Vec<String>),
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct Upstream {
    pub name: String,
    #[serde(alias = "baseUrl")]
    pub base_url: String,
    #[serde(default, alias = "apiKeyCommand")]
    pub api_key_command: Option<ApiKeyCommand>,
    #[serde(default, alias = "apiKeyEnv")]
    pub api_key_env: Option<String>,
    #[serde(default)]
    pub models: Vec<String>,
    #[serde(default, alias = "modelAlias")]
    pub model_alias: HashMap<String, String>,
    #[serde(default, alias = "timeoutMs")]
    pub timeout_ms: Option<u64>,
    #[serde(default, alias = "firstByteTimeoutMs")]
    pub first_byte_timeout_ms: Option<u64>,
    #[serde(default, alias = "extraHeaders")]
    pub extra_headers: HashMap<String, String>,
    #[serde(default, alias = "requestMetadata")]
    pub request_metadata: HashMap<String, serde_json::Value>,
}

impl Upstream {
    pub fn resolved_model(&self, incoming: &str) -> Option<String> {
        if self.models.iter().any(|m| m == incoming) {
            return Some(incoming.to_string());
        }
        self.model_alias.get(incoming).cloned()
    }
    pub fn first_byte_timeout_ms(&self, global: Option<u64>) -> u64 {
        self.first_byte_timeout_ms
            .or(self.timeout_ms)
            .or(global)
            .unwrap_or(DEFAULT_FIRST_BYTE_TIMEOUT_MS)
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct Config {
    #[serde(default)]
    pub port: Option<u16>,
    /// Loopback only; enforced in `resolved`.
    #[serde(default)]
    pub bind: Option<String>,
    #[serde(default)]
    pub token: Option<String>,
    #[serde(default, alias = "maxBodyBytes")]
    pub max_body_bytes: Option<usize>,
    #[serde(default, alias = "maxConcurrent")]
    pub max_concurrent: Option<usize>,
    #[serde(default, alias = "firstByteTimeoutMs")]
    pub first_byte_timeout_ms: Option<u64>,
    #[serde(default, alias = "logPath")]
    pub log_path: Option<String>,
    #[serde(default)]
    pub upstreams: Vec<Upstream>,
}

/// Config with every default applied and env overrides resolved.
/// `ROUTER_TOKEN` (even empty) and `ROUTER_PORT` win over the file,
/// matching the Node router's main-entry behaviour.
#[derive(Debug, Clone)]
pub struct ResolvedConfig {
    pub port: u16,
    pub bind: IpAddr,
    pub token: String,
    pub max_body_bytes: usize,
    pub max_concurrent: usize,
    pub first_byte_timeout_ms: Option<u64>,
    pub log_path: PathBuf,
    pub upstreams: Vec<Upstream>,
}

pub fn expand_tilde(path: &str) -> PathBuf {
    if let Some(rest) = path.strip_prefix("~/") {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join(rest);
        }
    }
    if path == "~" {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home);
        }
    }
    PathBuf::from(path)
}

pub fn default_config_path() -> PathBuf {
    if let Ok(p) = std::env::var("ROUTER_CONFIG") {
        if !p.is_empty() {
            return expand_tilde(&p);
        }
    }
    expand_tilde("~/.config/llm-router/config.toml")
}

pub fn default_log_path() -> PathBuf {
    if let Ok(x) = std::env::var("XDG_STATE_HOME") {
        if !x.is_empty() {
            return PathBuf::from(x).join("llm-router/router.log.jsonl");
        }
    }
    expand_tilde("~/.local/state/llm-router/router.log.jsonl")
}

impl Config {
    pub fn from_toml_file(path: &std::path::Path) -> Result<Self, String> {
        let text = std::fs::read_to_string(path)
            .map_err(|e| format!("cannot read config {}: {e}", path.display()))?;
        toml::from_str(&text).map_err(|e| format!("cannot parse config {}: {e}", path.display()))
    }

    pub fn resolved(&self) -> Result<ResolvedConfig, String> {
        let port = std::env::var("ROUTER_PORT")
            .ok()
            .and_then(|v| v.trim().parse::<u16>().ok())
            .or(self.port)
            .unwrap_or(DEFAULT_PORT);
        let bind_text = self.bind.clone().unwrap_or_else(|| "127.0.0.1".to_string());
        let bind: IpAddr = bind_text
            .parse()
            .map_err(|_| format!("invalid bind address: {bind_text}"))?;
        if !bind.is_loopback() {
            return Err(format!("refusing non-loopback bind address: {bind_text}"));
        }
        let token = match std::env::var_os("ROUTER_TOKEN") {
            Some(v) => v.to_string_lossy().into_owned(),
            None => self.token.clone().unwrap_or_default(),
        };
        let log_path = match &self.log_path {
            Some(p) if !p.is_empty() => expand_tilde(p),
            _ => default_log_path(),
        };
        Ok(ResolvedConfig {
            port,
            bind,
            token,
            max_body_bytes: self.max_body_bytes.unwrap_or(DEFAULT_MAX_BODY_BYTES),
            max_concurrent: self.max_concurrent.unwrap_or(DEFAULT_MAX_CONCURRENT).max(1),
            first_byte_timeout_ms: self.first_byte_timeout_ms,
            log_path,
            upstreams: self.upstreams.clone(),
        })
    }
}
