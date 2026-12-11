use crate::config::{ApiKeyCommand, ResolvedConfig, Upstream};
use crate::log::{entry, extract_usage, Logger};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::net::SocketAddr;
use std::process::Stdio;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{watch, Mutex as TokioMutex, Semaphore};
use tokio::task::JoinHandle;

const MODELS_TIMEOUT: Duration = Duration::from_secs(3);
const KEY_COMMAND_TIMEOUT: Duration = Duration::from_secs(15);
const ERROR_BODY_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_HEAD_LINE: usize = 16 * 1024;
const MAX_HEADERS_BYTES: usize = 64 * 1024;

/// Split halves of one client connection (owned, via `tokio::io::split`).
type Reader = BufReader<tokio::io::ReadHalf<TcpStream>>;
type Writer = tokio::io::WriteHalf<TcpStream>;

pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    let mut diff: u32 = (a.len() ^ b.len()) as u32;
    for i in 0..a.len().max(b.len()) {
        let x = a.get(i).copied().unwrap_or(0) as u32;
        let y = b.get(i).copied().unwrap_or(0) as u32;
        diff |= x ^ y;
    }
    diff == 0
}

fn status_text(code: u16) -> &'static str {
    match code {
        100 => "Continue",
        200 => "OK",
        201 => "Created",
        202 => "Accepted",
        204 => "No Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        402 => "Payment Required",
        403 => "Forbidden",
        404 => "Not Found",
        413 => "Payload Too Large",
        429 => "Too Many Requests",
        500 => "Internal Server Error",
        502 => "Bad Gateway",
        503 => "Service Unavailable",
        504 => "Gateway Timeout",
        _ => "Status",
    }
}

fn error_value(message: &str, kind: &str) -> Value {
    json!({ "error": { "message": message, "type": kind } })
}

struct State {
    cfg: ResolvedConfig,
    client: reqwest::Client,
    logger: Arc<Logger>,
    key_cache: TokioMutex<HashMap<String, String>>,
    semaphore: Arc<Semaphore>,
}

pub struct ServerHandle {
    shutdown_tx: watch::Sender<bool>,
    task: Option<JoinHandle<()>>,
}

impl ServerHandle {
    pub fn shutdown(&self) {
        let _ = self.shutdown_tx.send(true);
    }
    pub async fn wait(&mut self) {
        self.shutdown();
        if let Some(task) = self.task.take() {
            let _ = task.await;
        }
    }
    /// Raw task access for the binary's own supervision loop.
    pub fn task_mut(&mut self) -> Option<&mut JoinHandle<()>> {
        self.task.as_mut()
    }
}

struct DecrementGuard(Arc<AtomicUsize>);
impl Drop for DecrementGuard {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

pub async fn start_server(cfg: ResolvedConfig) -> std::io::Result<(SocketAddr, ServerHandle)> {
    let client = reqwest::Client::builder()
        .user_agent("llm-router/1.0")
        .build()
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e.to_string()))?;
    let permits = cfg.max_concurrent;
    let state = Arc::new(State {
        semaphore: Arc::new(Semaphore::new(permits)),
        logger: Arc::new(Logger::new(&cfg.log_path)),
        key_cache: TokioMutex::new(HashMap::new()),
        client,
        cfg,
    });
    let listener = TcpListener::bind((state.cfg.bind, state.cfg.port)).await?;
    let addr = listener.local_addr()?;
    let (shutdown_tx, mut shutdown_rx) = watch::channel(false);
    let task = tokio::spawn(async move {
        let in_flight = Arc::new(AtomicUsize::new(0usize));
        loop {
            tokio::select! {
                _ = shutdown_rx.changed() => break,
                accepted = listener.accept() => {
                    let (stream, _) = match accepted {
                        Ok(v) => v,
                        Err(_) => continue,
                    };
                    in_flight.fetch_add(1, Ordering::SeqCst);
                    let guard = DecrementGuard(in_flight.clone());
                    let st = state.clone();
                    tokio::spawn(async move {
                        let _guard = guard;
                        handle_connection(stream, st).await;
                    });
                }
            }
        }
        // Graceful drain: give in-flight requests up to 5s to finish.
        let start = Instant::now();
        while in_flight.load(Ordering::SeqCst) > 0 && start.elapsed() < Duration::from_secs(5) {
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    });
    Ok((addr, ServerHandle { shutdown_tx, task: Some(task) }))
}

// ---------- connection / request-head handling ----------

#[derive(Debug)]
struct RequestHead {
    method: String,
    path: String,
    version: String,
    headers: Vec<(String, String)>,
}

impl RequestHead {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(k, _)| k == name).map(|(_, v)| v.as_str())
    }
    fn has_body(&self) -> bool {
        if self.header("transfer-encoding").map(|v| v.to_ascii_lowercase().contains("chunked")).unwrap_or(false) {
            return true;
        }
        self.header("content-length").and_then(|v| v.trim().parse::<usize>().ok()).map(|n| n > 0).unwrap_or(false)
    }
    fn keep_alive(&self) -> bool {
        let conn = self.header("connection").map(|v| v.to_ascii_lowercase()).unwrap_or_default();
        if conn.contains("close") {
            return false;
        }
        if self.version == "HTTP/1.0" {
            return conn.contains("keep-alive");
        }
        true
    }
}

async fn read_line_limited(reader: &mut Reader, max: usize) -> std::io::Result<Option<String>> {
    let mut line = String::new();
    let n = reader.read_line(&mut line).await?;
    if n == 0 {
        return Ok(None);
    }
    if line.len() > max {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "line too long"));
    }
    Ok(Some(line))
}

async fn read_request_head(reader: &mut Reader) -> std::io::Result<Option<RequestHead>> {
    // Skip leading blank lines (tolerated by HTTP servers).
    let first = loop {
        match read_line_limited(reader, MAX_HEAD_LINE).await? {
            None => return Ok(None),
            Some(l) if l.trim().is_empty() => continue,
            Some(l) => break l,
        }
    };
    let mut parts = first.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let target = parts.next().unwrap_or("").to_string();
    let version = parts.next().unwrap_or("HTTP/1.1").to_string();
    if method.is_empty() || target.is_empty() {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "bad request line"));
    }
    let path = target.split('?').next().unwrap_or("/").to_string();
    let mut headers = Vec::new();
    let mut total = 0usize;
    loop {
        let line = match read_line_limited(reader, MAX_HEAD_LINE).await? {
            None => return Ok(None),
            Some(l) => l,
        };
        total += line.len();
        if total > MAX_HEADERS_BYTES {
            return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "headers too large"));
        }
        if line.trim().is_empty() {
            break;
        }
        if let Some(colon) = line.find(':') {
            let name = line[..colon].trim().to_ascii_lowercase();
            let value = line[colon + 1..].trim().to_string();
            headers.push((name, value));
        }
    }
    Ok(Some(RequestHead { method, path, version, headers }))
}

fn host_is_loopback(head: &RequestHead) -> bool {
    let raw = match head.header("host") {
        Some(h) => h.trim(),
        None => return false,
    };
    let host = if let Some(rest) = raw.strip_prefix('[') {
        match rest.find(']') {
            Some(end) => &rest[..end],
            None => rest,
        }
    } else {
        raw.split(':').next().unwrap_or(raw)
    };
    matches!(host.to_ascii_lowercase().as_str(), "127.0.0.1" | "localhost" | "::1")
}

async fn handle_connection(stream: TcpStream, state: Arc<State>) {
    let (read_half, mut writer) = tokio::io::split(stream);
    let mut reader = BufReader::with_capacity(16 * 1024, read_half);
    loop {
        let head = match read_request_head(&mut reader).await {
            Ok(Some(h)) => h,
            Ok(None) => return,
            Err(_) => {
                let _ = write_json(&mut writer, 400, &error_value("bad request", "invalid_request_error"), false).await;
                return;
            }
        };
        if !host_is_loopback(&head) {
            let _ = write_json(&mut writer, 403, &error_value("loopback host required", "invalid_request_error"), false).await;
            return;
        }
        // Concurrency bound: one permit per in-flight request.
        let permit = match state.semaphore.clone().try_acquire_owned() {
            Ok(p) => p,
            Err(_) => {
                let _ = write_json(&mut writer, 503, &error_value("too many concurrent requests", "server_error"), false).await;
                return;
            }
        };
        if !state.cfg.token.is_empty() {
            let presented = head
                .header("authorization")
                .map(|v| strip_bearer(v))
                .unwrap_or("");
            if presented.is_empty() || !constant_time_eq(presented.as_bytes(), state.cfg.token.as_bytes()) {
                drop(permit);
                let _ = write_json(&mut writer, 401, &error_value("unauthorized", "invalid_request_error"), false).await;
                return;
            }
        }
        let keep_req = head.keep_alive();
        let has_body = head.has_body();
        let keep_alive: bool;
        match (head.method.as_str(), head.path.as_str()) {
            ("GET", "/health") => {
                let _ = write_json(&mut writer, 200, &json!({ "status": "ok" }), keep_req && !has_body).await;
                keep_alive = keep_req && !has_body;
            }
            ("GET", "/ready") => {
                let names: Vec<Value> = state.cfg.upstreams.iter().map(|u| if u.name.is_empty() { Value::Null } else { json!(u.name) }).collect();
                let _ = write_json(&mut writer, 200, &json!({ "status": "ready", "upstreams": names }), keep_req && !has_body).await;
                keep_alive = keep_req && !has_body;
            }
            ("GET", "/v1/models") => {
                keep_alive = handle_models(&state, &head, &mut writer).await && keep_req && !has_body;
            }
            ("POST", "/v1/chat/completions") => {
                keep_alive = handle_chat(&state, &head, &mut reader, &mut writer).await && keep_req;
            }
            _ => {
                let _ = write_json(&mut writer, 404, &error_value("route not found", "invalid_request_error"), false).await;
                return;
            }
        }
        drop(permit);
        if !keep_alive {
            return;
        }
    }
}

fn strip_bearer(value: &str) -> &str {
    let v = value.trim();
    if v.len() >= 7 && v[..7].eq_ignore_ascii_case("Bearer ") {
        v[7..].trim()
    } else {
        v
    }
}

// ---------- response writers ----------

async fn write_head(w: &mut Writer, status: u16, headers: &[(&str, String)]) -> std::io::Result<()> {
    let mut out = format!("HTTP/1.1 {} {}\r\n", status, status_text(status));
    for (k, v) in headers {
        out.push_str(&format!("{}: {}\r\n", k, v));
    }
    out.push_str("\r\n");
    w.write_all(out.as_bytes()).await?;
    w.flush().await
}

async fn write_json(w: &mut Writer, status: u16, value: &Value, keep_alive: bool) -> std::io::Result<()> {
    let body = serde_json::to_vec(value).unwrap_or_default();
    write_bytes(w, status, "application/json", &body, keep_alive).await
}

async fn write_bytes(w: &mut Writer, status: u16, content_type: &str, body: &[u8], keep_alive: bool) -> std::io::Result<()> {
    write_head(
        w,
        status,
        &[
            ("content-type", content_type.to_string()),
            ("content-length", body.len().to_string()),
            ("connection", if keep_alive { "keep-alive".into() } else { "close".into() }),
        ],
    )
    .await?;
    w.write_all(body).await?;
    w.flush().await
}

async fn write_head_chunked(w: &mut Writer, status: u16, content_type: &str, keep_alive: bool) -> std::io::Result<()> {
    write_head(
        w,
        status,
        &[
            ("content-type", content_type.to_string()),
            ("cache-control", "no-cache".into()),
            ("transfer-encoding", "chunked".into()),
            ("connection", if keep_alive { "keep-alive".into() } else { "close".into() }),
        ],
    )
    .await
}

async fn write_chunk(w: &mut Writer, bytes: &[u8]) -> std::io::Result<()> {
    w.write_all(format!("{:x}\r\n", bytes.len()).as_bytes()).await?;
    w.write_all(bytes).await?;
    w.write_all(b"\r\n").await?;
    w.flush().await
}

async fn finish_chunked(w: &mut Writer) -> std::io::Result<()> {
    w.write_all(b"0\r\n\r\n").await?;
    w.flush().await
}

// ---------- request body ----------

enum BodyError {
    TooLarge,
    Invalid,
    Closed,
}

async fn read_body(reader: &mut Reader, head: &RequestHead, max: usize) -> Result<Vec<u8>, BodyError> {
    let chunked = head.header("transfer-encoding").map(|v| v.to_ascii_lowercase().contains("chunked")).unwrap_or(false);
    if chunked {
        let mut body: Vec<u8> = Vec::new();
        loop {
            let line = match read_line_limited(reader, MAX_HEAD_LINE).await {
                Ok(Some(l)) => l,
                Ok(None) => return Err(BodyError::Closed),
                Err(_) => return Err(BodyError::Invalid),
            };
            let size_text = line.trim().split(';').next().unwrap_or("").trim();
            let size = match usize::from_str_radix(size_text, 16) {
                Ok(n) => n,
                Err(_) => return Err(BodyError::Invalid),
            };
            if size == 0 {
                // Trailers until an empty line.
                loop {
                    match read_line_limited(reader, MAX_HEAD_LINE).await {
                        Ok(Some(l)) if l.trim().is_empty() => break,
                        Ok(Some(_)) => continue,
                        Ok(None) => break,
                        Err(_) => break,
                    }
                }
                break;
            }
            if body.len() + size > max {
                return Err(BodyError::TooLarge);
            }
            let mut chunk = vec![0u8; size];
            if reader.read_exact(&mut chunk).await.is_err() {
                return Err(BodyError::Closed);
            }
            let mut crlf = [0u8; 2];
            if reader.read_exact(&mut crlf).await.is_err() {
                return Err(BodyError::Closed);
            }
            body.extend_from_slice(&chunk);
        }
        return Ok(body);
    }
    let len: usize = head.header("content-length").and_then(|v| v.trim().parse().ok()).unwrap_or(0);
    if len > max {
        return Err(BodyError::TooLarge);
    }
    let mut body = vec![0u8; len];
    if len > 0 && reader.read_exact(&mut body).await.is_err() {
        return Err(BodyError::Closed);
    }
    Ok(body)
}

// ---------- upstream key resolution (never logged) ----------

async fn run_key_command(cmd: &ApiKeyCommand) -> String {
    let mut command = match cmd {
        ApiKeyCommand::Shell(s) => {
            let mut c = tokio::process::Command::new("sh");
            c.args(["-c", s]);
            c
        }
        ApiKeyCommand::Argv(v) => {
            if v.is_empty() {
                return String::new();
            }
            let mut c = tokio::process::Command::new(&v[0]);
            c.args(&v[1..]);
            c
        }
    };
    command.stdin(Stdio::null()).stderr(Stdio::null()).stdout(Stdio::piped());
    match tokio::time::timeout(KEY_COMMAND_TIMEOUT, command.output()).await {
        Ok(Ok(out)) if out.status.success() && out.stdout.len() <= 4096 => {
            String::from_utf8_lossy(&out.stdout).trim().to_string()
        }
        _ => String::new(),
    }
}

async fn resolve_key(state: &State, upstream: &Upstream) -> String {
    if let Some(env_name) = &upstream.api_key_env {
        if let Ok(v) = std::env::var(env_name) {
            if !v.is_empty() {
                return v;
            }
        }
    }
    if let Some(cmd) = &upstream.api_key_command {
        let cache_key = if upstream.name.is_empty() { upstream.base_url.clone() } else { upstream.name.clone() };
        {
            let cache = state.key_cache.lock().await;
            if let Some(k) = cache.get(&cache_key) {
                return k.clone();
            }
        }
        let key = run_key_command(cmd).await;
        {
            let mut cache = state.key_cache.lock().await;
            cache.insert(cache_key, key.clone());
        }
        return key;
    }
    String::new()
}

async fn resolve_bearer(state: &State, upstream: &Upstream, incoming_auth: Option<&str>) -> String {
    let configured = resolve_key(state, upstream).await;
    if !configured.is_empty() {
        return format!("Bearer {configured}");
    }
    if let Some(presented) = incoming_auth {
        // Never forward the router's own token upstream as if it were a
        // provider key. The app's provider key (sent when no router token
        // is configured) is forwarded, mirroring the Node router.
        if !state.cfg.token.is_empty() && constant_time_eq(strip_bearer(presented).as_bytes(), state.cfg.token.as_bytes()) {
            return String::new();
        }
        if presented.len() >= 7 && presented[..7].eq_ignore_ascii_case("bearer ") {
            return presented.to_string();
        }
    }
    String::new()
}

fn fill_placeholders(value: &str, session_id: &str) -> String {
    value.replace("$sessionId", session_id)
}

// ---------- /v1/models ----------

async fn handle_models(state: &State, head: &RequestHead, writer: &mut Writer) -> bool {
    let started = Instant::now();
    let incoming_auth = head.header("authorization");
    let mut seen: HashSet<String> = HashSet::new();
    let mut data: Vec<Value> = Vec::new();
    for upstream in &state.cfg.upstreams {
        let bearer = resolve_bearer(state, upstream, incoming_auth).await;
        let url = format!("{}/models", upstream.base_url.trim_end_matches('/'));
        let mut req = state.client.get(&url);
        if !bearer.is_empty() {
            req = req.header("authorization", bearer);
        }
        let fetched = tokio::time::timeout(MODELS_TIMEOUT, req.send()).await;
        let resp = match fetched {
            Ok(Ok(r)) if r.status().is_success() => r,
            _ => continue,
        };
        let bytes = match tokio::time::timeout(MODELS_TIMEOUT, resp.bytes()).await {
            Ok(Ok(b)) => b,
            _ => continue,
        };
        let payload: Value = match serde_json::from_slice(&bytes) {
            Ok(v) => v,
            Err(_) => continue,
        };
        if let Some(models) = payload.get("data").and_then(|d| d.as_array()) {
            for m in models {
                if let Some(id) = m.get("id").and_then(|i| i.as_str()) {
                    if seen.insert(id.to_string()) {
                        data.push(json!({ "id": id, "object": "model", "owned_by": upstream.name }));
                    }
                }
            }
        }
    }
    if data.is_empty() {
        for upstream in &state.cfg.upstreams {
            let mut ids: Vec<String> = upstream.models.clone();
            let mut alias_keys: Vec<&String> = upstream.model_alias.keys().collect();
            alias_keys.sort();
            for k in alias_keys {
                ids.push(upstream.model_alias[k].clone());
            }
            for id in ids {
                if seen.insert(id.clone()) {
                    data.push(json!({ "id": id, "object": "model", "owned_by": upstream.name }));
                }
            }
        }
    }
    let elapsed = started.elapsed().as_millis();
    state.logger.log(entry(
        "/v1/models", None, None, None, false, 200,
        Some(elapsed), elapsed, None, false, &[], None,
    ));
    let _ = write_json(writer, 200, &json!({ "object": "list", "data": data }), true).await;
    true
}

// ---------- /v1/chat/completions ----------

fn push_tail(tail: &mut String, text: &str) {
    tail.push_str(text);
    if tail.len() > 400_000 {
        let mut cut = tail.len() - 200_000;
        while cut < tail.len() && !tail.is_char_boundary(cut) {
            cut += 1;
        }
        tail.drain(..cut);
    }
}

#[allow(clippy::too_many_arguments)]
fn log_chat(
    state: &State,
    upstream: Option<&str>,
    model: &str,
    upstream_model: Option<&str>,
    stream: bool,
    status: u16,
    first_byte_ms: Option<u128>,
    total_ms: u128,
    usage: Option<Value>,
    sent_bytes: bool,
    fallthrough: &[(Option<String>, String)],
    error: Option<&str>,
) {
    state.logger.log(entry(
        "/v1/chat/completions", upstream, Some(model), upstream_model, stream, status,
        first_byte_ms, total_ms, usage, sent_bytes, fallthrough, error,
    ));
}

async fn handle_chat(
    state: &State,
    head: &RequestHead,
    reader: &mut Reader,
    writer: &mut Writer,
) -> bool {
    let started = Instant::now();
    let keep_alive = head.keep_alive();
    let raw_body = match read_body(reader, head, state.cfg.max_body_bytes).await {
        Ok(b) => b,
        Err(BodyError::TooLarge) => {
            log_chat(state, None, "", None, false, 413, None, started.elapsed().as_millis(), None, false, &[], Some("request-too-large"));
            let _ = write_json(writer, 413, &error_value("request body too large", "invalid_request_error"), false).await;
            return false;
        }
        Err(BodyError::Closed) => return false,
        Err(BodyError::Invalid) => {
            log_chat(state, None, "", None, false, 400, None, started.elapsed().as_millis(), None, false, &[], Some("invalid-json"));
            let _ = write_json(writer, 400, &error_value("request body is not valid JSON", "invalid_request_error"), false).await;
            return false;
        }
    };
    let body_value: Value = match serde_json::from_slice(&raw_body) {
        Ok(v) if !raw_body.is_empty() => v,
        Ok(_) => json!({}),
        Err(_) => {
            log_chat(state, None, "", None, false, 400, None, started.elapsed().as_millis(), None, false, &[], Some("invalid-json"));
            let _ = write_json(writer, 400, &error_value("request body is not valid JSON", "invalid_request_error"), keep_alive).await;
            return keep_alive;
        }
    };
    let incoming_model = body_value.get("model").and_then(|m| m.as_str()).unwrap_or("").to_string();
    let stream = body_value.get("stream").and_then(|s| s.as_bool()).unwrap_or(false);
    let incoming_auth = head.header("authorization").map(|s| s.to_string());

    let resolving: Vec<(usize, String)> = state
        .cfg
        .upstreams
        .iter()
        .enumerate()
        .filter_map(|(i, u)| u.resolved_model(&incoming_model).map(|m| (i, m)))
        .collect();

    if resolving.is_empty() {
        log_chat(state, None, &incoming_model, None, stream, 404, None, started.elapsed().as_millis(), None, false, &[], Some("model-not-known"));
        let _ = write_json(writer, 404, &error_value(&format!("model not found: {incoming_model}"), "invalid_request_error"), keep_alive).await;
        return keep_alive;
    }

    let mut fallthrough: Vec<(Option<String>, String)> = Vec::new();
    let mut last_failure: Option<(u16, Vec<u8>, String)> = None;

    for (index, (up_idx, resolved_model)) in resolving.iter().enumerate() {
        let upstream = &state.cfg.upstreams[*up_idx];
        let is_last = index + 1 == resolving.len();
        let attempt_started = Instant::now();
        let first_byte_dur = Duration::from_millis(upstream.first_byte_timeout_ms(state.cfg.first_byte_timeout_ms));
        let deadline = attempt_started + first_byte_dur;
        let session_id = uuid::Uuid::new_v4().to_string();
        let bearer = resolve_bearer(state, upstream, incoming_auth.as_deref()).await;

        // Outbound body: byte-identical passthrough unless the model must be
        // rewritten or per-upstream metadata must be merged (the Node router
        // reserialised in exactly those cases too).
        let outbound: Vec<u8> = if *resolved_model != incoming_model || !upstream.request_metadata.is_empty() {
            let mut v = body_value.clone();
            if let Some(obj) = v.as_object_mut() {
                obj.insert("model".to_string(), json!(resolved_model));
                if !upstream.request_metadata.is_empty() {
                    let mut metadata = match obj.get("metadata").cloned() {
                        Some(Value::Object(m)) => m,
                        _ => serde_json::Map::new(),
                    };
                    for (k, val) in &upstream.request_metadata {
                        let filled = match val {
                            Value::String(s) => json!(fill_placeholders(s, &session_id)),
                            other => other.clone(),
                        };
                        metadata.insert(k.clone(), filled);
                    }
                    obj.insert("metadata".to_string(), Value::Object(metadata));
                }
            }
            serde_json::to_vec(&v).unwrap_or_else(|_| raw_body.clone())
        } else {
            raw_body.clone()
        };

        let mut header_map = reqwest::header::HeaderMap::new();
        header_map.insert(reqwest::header::CONTENT_TYPE, reqwest::header::HeaderValue::from_static("application/json"));
        if !bearer.is_empty() {
            if let Ok(v) = reqwest::header::HeaderValue::from_str(&bearer) {
                header_map.insert(reqwest::header::AUTHORIZATION, v);
            }
        }
        for (name, value) in &upstream.extra_headers {
            if let (Ok(n), Ok(v)) = (
                reqwest::header::HeaderName::from_bytes(name.as_bytes()),
                reqwest::header::HeaderValue::from_str(&fill_placeholders(value, &session_id)),
            ) {
                // Extra headers apply after auth, mirroring the Node router.
                header_map.insert(n, v);
            }
        }
        let url = format!("{}/chat/completions", upstream.base_url.trim_end_matches('/'));
        let request = state.client.post(&url).headers(header_map).body(outbound);
        let remaining = deadline.saturating_duration_since(Instant::now());
        let mut resp = match tokio::time::timeout(remaining, request.send()).await {
            Err(_) => {
                fallthrough.push((Some(upstream.name.clone()), "first-byte-timeout".to_string()));
                last_failure = Some((502, serde_json::to_vec(&error_value("upstream unreachable", "server_error")).unwrap_or_default(), "application/json".to_string()));
                continue;
            }
            Ok(Err(_)) => {
                fallthrough.push((Some(upstream.name.clone()), "transport-error".to_string()));
                last_failure = Some((502, serde_json::to_vec(&error_value("upstream unreachable", "server_error")).unwrap_or_default(), "application/json".to_string()));
                continue;
            }
            Ok(Ok(r)) => r,
        };
        let status = resp.status().as_u16();
        let upstream_ct = resp
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(|s| s.to_string());

        let fallthrough_status = status == 402 || status >= 500;
        if fallthrough_status && !is_last {
            let bytes = match tokio::time::timeout(ERROR_BODY_TIMEOUT, resp.bytes()).await {
                Ok(Ok(b)) => b.to_vec(),
                _ => Vec::new(),
            };
            let reason = if status == 402 { "status-402".to_string() } else { format!("status-{status}") };
            fallthrough.push((Some(upstream.name.clone()), reason));
            last_failure = Some((status, bytes, upstream_ct.clone().unwrap_or_else(|| "application/json".to_string())));
            continue;
        }

        if stream {
            // Peek the first chunk before committing any byte to the client,
            // so a first-byte timeout here can still fall through.
            let remaining = deadline.saturating_duration_since(Instant::now());
            let first = match tokio::time::timeout(remaining, resp.chunk()).await {
                Err(_) => {
                    fallthrough.push((Some(upstream.name.clone()), "first-byte-timeout".to_string()));
                    last_failure = Some((502, serde_json::to_vec(&error_value("upstream unreachable", "server_error")).unwrap_or_default(), "application/json".to_string()));
                    continue;
                }
                Ok(Err(_)) => {
                    fallthrough.push((Some(upstream.name.clone()), "transport-error".to_string()));
                    last_failure = Some((502, serde_json::to_vec(&error_value("upstream unreachable", "server_error")).unwrap_or_default(), "application/json".to_string()));
                    continue;
                }
                Ok(Ok(v)) => v,
            };
            let first_byte_ms = attempt_started.elapsed().as_millis();
            let ct = upstream_ct.clone().unwrap_or_else(|| "text/event-stream".to_string());
            if write_head_chunked(writer, status, &ct, keep_alive).await.is_err() {
                return false;
            }
            let Some(first_bytes) = first else {
                let _ = finish_chunked(writer).await;
                log_chat(state, Some(&upstream.name), &incoming_model, Some(resolved_model), stream, status, Some(first_byte_ms), started.elapsed().as_millis(), None, false, &fallthrough, None);
                return keep_alive;
            };
            let mut tail = String::new();
            push_tail(&mut tail, &String::from_utf8_lossy(&first_bytes));
            let mut usage = extract_usage(&tail);
            if write_chunk(writer, &first_bytes).await.is_err() {
                log_chat(state, Some(&upstream.name), &incoming_model, Some(resolved_model), stream, status, Some(first_byte_ms), started.elapsed().as_millis(), usage, true, &fallthrough, Some("stream-interrupted-after-bytes"));
                return false;
            }
            let mut stream_error = false;
            loop {
                match resp.chunk().await {
                    Ok(Some(chunk)) => {
                        push_tail(&mut tail, &String::from_utf8_lossy(&chunk));
                        if let Some(u) = extract_usage(&tail) {
                            usage = Some(u);
                        }
                        if write_chunk(writer, &chunk).await.is_err() {
                            stream_error = true;
                            break;
                        }
                    }
                    Ok(None) => break,
                    Err(_) => {
                        stream_error = true;
                        break;
                    }
                }
            }
            let _ = finish_chunked(writer).await;
            log_chat(
                state, Some(&upstream.name), &incoming_model, Some(resolved_model), stream, status,
                Some(first_byte_ms), started.elapsed().as_millis(), usage, true, &fallthrough,
                if stream_error { Some("stream-interrupted-after-bytes") } else { None },
            );
            return keep_alive && !stream_error;
        }

        // Non-streaming: collect the body, then forward the exact bytes.
        let mut collected: Vec<u8> = Vec::new();
        let mut first_byte_ms: Option<u128> = None;
        let mut failure_reason: Option<String> = None;
        loop {
            let step = if first_byte_ms.is_none() && collected.is_empty() {
                let remaining = deadline.saturating_duration_since(Instant::now());
                match tokio::time::timeout(remaining, resp.chunk()).await {
                    Err(_) => Err("first-byte-timeout".to_string()),
                    Ok(Ok(v)) => Ok(v),
                    Ok(Err(_)) => Err("transport-error".to_string()),
                }
            } else {
                match resp.chunk().await {
                    Ok(v) => Ok(v),
                    Err(_) => Err("transport-error".to_string()),
                }
            };
            match step {
                Ok(Some(chunk)) => {
                    if first_byte_ms.is_none() {
                        first_byte_ms = Some(attempt_started.elapsed().as_millis());
                    }
                    collected.extend_from_slice(&chunk);
                }
                Ok(None) => break,
                Err(reason) => {
                    failure_reason = Some(reason);
                    break;
                }
            }
        }
        if let Some(reason) = failure_reason {
            fallthrough.push((Some(upstream.name.clone()), reason));
            last_failure = Some((502, serde_json::to_vec(&error_value("upstream unreachable", "server_error")).unwrap_or_default(), "application/json".to_string()));
            continue;
        }
        let first_byte_ms = first_byte_ms.unwrap_or_else(|| attempt_started.elapsed().as_millis());
        let usage = if (200..300).contains(&status) {
            serde_json::from_slice::<Value>(&collected)
                .ok()
                .and_then(|v| v.get("usage").cloned())
                .or_else(|| extract_usage(&String::from_utf8_lossy(&collected)))
        } else {
            None
        };
        let sent = !collected.is_empty();
        let ct = upstream_ct.clone().unwrap_or_else(|| "application/json".to_string());
        log_chat(state, Some(&upstream.name), &incoming_model, Some(resolved_model), stream, status, Some(first_byte_ms), started.elapsed().as_millis(), usage, sent, &fallthrough, None);
        let _ = write_bytes(writer, status, &ct, &collected, keep_alive).await;
        return keep_alive;
    }

    let (status, body, ct) = last_failure.unwrap_or_else(|| {
        (502, serde_json::to_vec(&error_value("all upstreams failed", "server_error")).unwrap_or_default(), "application/json".to_string())
    });
    log_chat(state, None, &incoming_model, None, stream, status, None, started.elapsed().as_millis(), None, false, &fallthrough, Some("all-upstreams-failed"));
    let _ = write_bytes(writer, status, &ct, &body, keep_alive).await;
    keep_alive
}
