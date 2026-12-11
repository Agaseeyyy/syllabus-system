use llm_router::{start_server, ApiKeyCommand, ResolvedConfig, ServerHandle, Upstream};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::sync::Mutex as StdMutex;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::time::sleep;

// ---------------- fake upstream ----------------

#[derive(Clone, Debug)]
#[allow(dead_code)]
struct Captured {
    path: String,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

impl Captured {
    fn header(&self, name: &str) -> Option<String> {
        self.headers.iter().find(|(k, _)| k == name).map(|(_, v)| v.clone())
    }
    fn body_json(&self) -> Value {
        serde_json::from_slice(&self.body).unwrap_or(Value::Null)
    }
}

#[derive(Clone)]
enum Behavior {
    Json { status: u16, payload: String },
    DelayedJson { delay_ms: u64, status: u16, payload: String },
    StreamingOk,
    BrokenAfterFirstChunk,
}

struct FakeUpstream {
    base_url: String,
    captured: Arc<StdMutex<Vec<Captured>>>,
    hits: Arc<AtomicUsize>,
}

fn reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        402 => "Payment Required",
        500 => "Internal Server Error",
        _ => "Status",
    }
}

type FakeWriter = tokio::io::WriteHalf<TcpStream>;

async fn write_raw_json(w: &mut FakeWriter, status: u16, body: &[u8]) {
    let head = format!(
        "HTTP/1.1 {} {}\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        status,
        reason(status),
        body.len()
    );
    let _ = w.write_all(head.as_bytes()).await;
    let _ = w.write_all(body).await;
    let _ = w.flush().await;
}

async fn write_chunk_frame(w: &mut FakeWriter, bytes: &[u8]) {
    let _ = w.write_all(format!("{:x}\r\n", bytes.len()).as_bytes()).await;
    let _ = w.write_all(bytes).await;
    let _ = w.write_all(b"\r\n").await;
    let _ = w.flush().await;
}

async fn read_fake_request(reader: &mut BufReader<tokio::io::ReadHalf<TcpStream>>) -> Option<Captured> {
    let mut first = String::new();
    if reader.read_line(&mut first).await.ok()? == 0 {
        return None;
    }
    let path = first.split_whitespace().nth(1).unwrap_or("/").to_string();
    let mut headers = Vec::new();
    loop {
        let mut line = String::new();
        let n = reader.read_line(&mut line).await.ok()?;
        if n == 0 || line.trim().is_empty() {
            break;
        }
        if let Some(c) = line.find(':') {
            headers.push((line[..c].trim().to_ascii_lowercase(), line[c + 1..].trim().to_string()));
        }
    }
    let len: usize = headers
        .iter()
        .find(|(k, _)| k == "content-length")
        .and_then(|(_, v)| v.parse().ok())
        .unwrap_or(0);
    let mut body = vec![0u8; len];
    if len > 0 {
        reader.read_exact(&mut body).await.ok()?;
    }
    Some(Captured { path, headers, body })
}

async fn spawn_fake(behavior: Behavior) -> FakeUpstream {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let captured = Arc::new(StdMutex::new(Vec::new()));
    let hits = Arc::new(AtomicUsize::new(0));
    let cap = captured.clone();
    let hit = hits.clone();
    tokio::spawn(async move {
        loop {
            let (stream, _) = match listener.accept().await {
                Ok(v) => v,
                Err(_) => continue,
            };
            let cap = cap.clone();
            let hit = hit.clone();
            let behavior = behavior.clone();
            tokio::spawn(async move {
                let (read_half, mut writer) = tokio::io::split(stream);
                let mut reader = BufReader::new(read_half);
                let req = match read_fake_request(&mut reader).await {
                    Some(r) => r,
                    None => return,
                };
                hit.fetch_add(1, Ordering::SeqCst);
                cap.lock().unwrap().push(req.clone());
                let model = req.body_json().get("model").and_then(|m| m.as_str()).unwrap_or("").to_string();
                match behavior {
                    Behavior::Json { status, payload } => {
                        let body = payload.replace("__ECHO_MODEL__", &model);
                        write_raw_json(&mut writer, status, body.as_bytes()).await;
                    }
                    Behavior::DelayedJson { delay_ms, status, payload } => {
                        sleep(Duration::from_millis(delay_ms)).await;
                        let body = payload.replace("__ECHO_MODEL__", &model);
                        write_raw_json(&mut writer, status, body.as_bytes()).await;
                    }
                    Behavior::StreamingOk => {
                        let head = "HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ntransfer-encoding: chunked\r\nconnection: close\r\n\r\n";
                        let _ = writer.write_all(head.as_bytes()).await;
                        for chunk in [
                            "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\n",
                            "data: {\"choices\":[{\"delta\":{\"content\":\"lo\"}}],\"usage\":{\"total_tokens\":3}}\n\n",
                            "data: [DONE]\n\n",
                        ] {
                            write_chunk_frame(&mut writer, chunk.as_bytes()).await;
                        }
                        let _ = writer.write_all(b"0\r\n\r\n").await;
                        let _ = writer.flush().await;
                    }
                    Behavior::BrokenAfterFirstChunk => {
                        let head = "HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ntransfer-encoding: chunked\r\nconnection: close\r\n\r\n";
                        let _ = writer.write_all(head.as_bytes()).await;
                        let _ = writer.flush().await;
                        write_chunk_frame(&mut writer, b"data: {\"choices\":[{\"delta\":{\"content\":\"first\"}}]}\n\n").await;
                        sleep(Duration::from_millis(30)).await;
                        // Dropping the socket here breaks the stream mid-body.
                    }
                }
            });
        }
    });
    FakeUpstream { base_url: format!("http://127.0.0.1:{port}/v1"), captured, hits }
}

// ---------------- router under test ----------------

struct TestRouter {
    addr: SocketAddr,
    log_path: PathBuf,
    handle: ServerHandle,
}

static COUNTER: AtomicUsize = AtomicUsize::new(0);

async fn start_router(upstreams: Vec<Upstream>, token: Option<String>) -> TestRouter {
    let n = COUNTER.fetch_add(1, Ordering::SeqCst);
    let log_path = std::env::temp_dir().join(format!("llm-router-test-{}-{n}.jsonl", std::process::id()));
    let _ = std::fs::remove_file(&log_path);
    let cfg = ResolvedConfig {
        port: 0,
        bind: "127.0.0.1".parse().unwrap(),
        token: token.unwrap_or_default(),
        max_body_bytes: 32 * 1024 * 1024,
        max_concurrent: 32,
        first_byte_timeout_ms: Some(30_000),
        log_path: log_path.clone(),
        upstreams,
    };
    let (addr, handle) = start_server(cfg).await.unwrap();
    TestRouter { addr, log_path, handle }
}

impl TestRouter {
    async fn stop(mut self) {
        self.handle.wait().await;
    }
}

fn upstream(name: &str, base_url: &str, models: &[&str]) -> Upstream {
    Upstream {
        name: name.to_string(),
        base_url: base_url.to_string(),
        api_key_command: None,
        api_key_env: None,
        models: models.iter().map(|s| s.to_string()).collect(),
        model_alias: HashMap::new(),
        timeout_ms: Some(2000),
        first_byte_timeout_ms: None,
        extra_headers: HashMap::new(),
        request_metadata: HashMap::new(),
    }
}

// ---------------- raw HTTP client ----------------

#[allow(dead_code)]
struct RawResponse {
    status: u16,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

impl RawResponse {
    fn json(&self) -> Value {
        serde_json::from_slice(&self.body).unwrap_or(Value::Null)
    }
    fn text(&self) -> String {
        String::from_utf8_lossy(&self.body).into_owned()
    }
}

async fn send_request(
    addr: SocketAddr,
    method: &str,
    path: &str,
    extra_headers: &[(&str, &str)],
    body: Option<&[u8]>,
    host: Option<&str>,
) -> RawResponse {
    let mut stream = TcpStream::connect(addr).await.unwrap();
    let host = host.unwrap_or(&format!("127.0.0.1:{}", addr.port())).to_string();
    let mut req = format!("{method} {path} HTTP/1.1\r\nhost: {host}\r\nconnection: close\r\n");
    for (k, v) in extra_headers {
        req.push_str(&format!("{k}: {v}\r\n"));
    }
    if let Some(b) = body {
        req.push_str("content-type: application/json\r\n");
        req.push_str(&format!("content-length: {}\r\n", b.len()));
    }
    req.push_str("\r\n");
    stream.write_all(req.as_bytes()).await.unwrap();
    if let Some(b) = body {
        stream.write_all(b).await.unwrap();
    }
    let _ = stream.flush().await;

    let mut reader = BufReader::new(stream);
    let mut status_line = String::new();
    reader.read_line(&mut status_line).await.unwrap();
    let status: u16 = status_line.split_whitespace().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let mut headers = Vec::new();
    loop {
        let mut line = String::new();
        let n = reader.read_line(&mut line).await.unwrap();
        if n == 0 || line.trim().is_empty() {
            break;
        }
        if let Some(c) = line.find(':') {
            headers.push((line[..c].trim().to_ascii_lowercase(), line[c + 1..].trim().to_string()));
        }
    }
    let header = |name: &str| headers.iter().find(|(k, _)| k == name).map(|(_, v)| v.clone()).unwrap_or_default();
    let mut body_bytes: Vec<u8> = Vec::new();
    if header("transfer-encoding").contains("chunked") {
        loop {
            let mut size_line = String::new();
            let n = reader.read_line(&mut size_line).await.unwrap();
            if n == 0 {
                break;
            }
            let size = usize::from_str_radix(size_line.trim().split(';').next().unwrap_or("0"), 16).unwrap_or(0);
            if size == 0 {
                break;
            }
            let mut chunk = vec![0u8; size];
            reader.read_exact(&mut chunk).await.unwrap();
            body_bytes.extend_from_slice(&chunk);
            let mut crlf = [0u8; 2];
            let _ = reader.read_exact(&mut crlf).await;
        }
    } else if let Ok(len) = header("content-length").parse::<usize>() {
        body_bytes = vec![0u8; len];
        reader.read_exact(&mut body_bytes).await.unwrap();
    } else {
        let _ = reader.read_to_end(&mut body_bytes).await;
    }
    RawResponse { status, headers, body: body_bytes }
}

async fn post_chat(addr: SocketAddr, body: Value, auth: Option<&str>) -> RawResponse {
    let bytes = serde_json::to_vec(&body).unwrap();
    let headers: Vec<(&str, &str)> = match auth {
        Some(a) => vec![("authorization", a)],
        None => vec![],
    };
    send_request(addr, "POST", "/v1/chat/completions", &headers, Some(&bytes), None).await
}

fn read_log(path: &PathBuf) -> Vec<Value> {
    let text = std::fs::read_to_string(path).unwrap_or_default();
    text.lines().filter(|l| !l.trim().is_empty()).map(|l| serde_json::from_str(l).unwrap()).collect()
}

fn json_body(payload: &str) -> Value {
    serde_json::from_str(payload).unwrap()
}

// ---------------- tests ----------------

#[tokio::test]
async fn non_streaming_passthrough_with_known_model() {
    let fake = spawn_fake(Behavior::Json {
        status: 200,
        payload: r#"{"id":"chatcmpl-1","echoModel":"__ECHO_MODEL__","choices":[{"message":{"role":"assistant","content":"hello"}}],"usage":{"total_tokens":7}}"#.to_string(),
    })
    .await;
    let router = start_router(vec![upstream("up1", &fake.base_url, &["m1"])], None).await;
    let res = post_chat(router.addr, json!({ "model": "m1", "messages": [{ "role": "user", "content": "hi" }] }), None).await;
    assert_eq!(res.status, 200);
    let payload = res.json();
    assert_eq!(payload["echoModel"], "m1");
    assert_eq!(payload["choices"][0]["message"]["content"], "hello");
    let entries = read_log(&router.log_path);
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0]["upstream"], "up1");
    assert_eq!(entries[0]["usage"]["total_tokens"], 7);
    assert_eq!(entries[0]["stream"], false);
    router.stop().await;
}

#[tokio::test]
async fn streaming_passthrough_forwards_sse_chunks() {
    let fake = spawn_fake(Behavior::StreamingOk).await;
    let router = start_router(vec![upstream("up1", &fake.base_url, &["m1"])], None).await;
    let res = post_chat(router.addr, json!({ "model": "m1", "stream": true, "messages": [] }), None).await;
    assert_eq!(res.status, 200);
    let text = res.text();
    assert!(text.contains("Hel"), "missing Hel: {text}");
    assert!(text.contains("lo"), "missing lo: {text}");
    assert!(text.contains("[DONE]"), "missing [DONE]: {text}");
    assert_eq!(fake.hits.load(Ordering::SeqCst), 1);
    let entries = read_log(&router.log_path);
    assert_eq!(entries[0]["stream"], true);
    assert_eq!(entries[0]["usage"]["total_tokens"], 3);
    router.stop().await;
}

#[tokio::test]
async fn fallback_on_402() {
    let billing = spawn_fake(Behavior::Json { status: 402, payload: r#"{"error":{"message":"Payment Required"}}"#.to_string() }).await;
    let healthy = spawn_fake(Behavior::Json {
        status: 200,
        payload: r#"{"choices":[{"message":{"content":"second"}}]}"#.to_string(),
    })
    .await;
    let router = start_router(
        vec![upstream("billing", &billing.base_url, &["m1"]), upstream("healthy", &healthy.base_url, &["m1"])],
        None,
    )
    .await;
    let res = post_chat(router.addr, json!({ "model": "m1", "messages": [] }), None).await;
    assert_eq!(res.status, 200);
    assert_eq!(res.json()["choices"][0]["message"]["content"], "second");
    let entries = read_log(&router.log_path);
    assert_eq!(entries[0]["upstream"], "healthy");
    assert_eq!(entries[0]["fallthrough"][0]["upstream"], "billing");
    assert_eq!(entries[0]["fallthrough"][0]["reason"], "status-402");
    router.stop().await;
}

#[tokio::test]
async fn fallback_on_first_byte_timeout() {
    let slow = spawn_fake(Behavior::DelayedJson {
        delay_ms: 400,
        status: 200,
        payload: r#"{"choices":[]}"#.to_string(),
    })
    .await;
    let healthy = spawn_fake(Behavior::Json {
        status: 200,
        payload: r#"{"choices":[{"message":{"content":"fast"}}]}"#.to_string(),
    })
    .await;
    let mut slow_up = upstream("slow", &slow.base_url, &["m1"]);
    slow_up.timeout_ms = Some(80);
    let router = start_router(vec![slow_up, upstream("healthy", &healthy.base_url, &["m1"])], None).await;
    let res = post_chat(router.addr, json!({ "model": "m1", "messages": [] }), None).await;
    assert_eq!(res.status, 200);
    assert_eq!(res.json()["choices"][0]["message"]["content"], "fast");
    let entries = read_log(&router.log_path);
    assert_eq!(entries[0]["fallthrough"][0]["reason"], "first-byte-timeout");
    router.stop().await;
}

#[tokio::test]
async fn no_fallback_after_bytes_streamed() {
    let broken = spawn_fake(Behavior::BrokenAfterFirstChunk).await;
    let healthy = spawn_fake(Behavior::Json { status: 200, payload: r#"{"choices":[]}"#.to_string() }).await;
    let router = start_router(
        vec![upstream("broken", &broken.base_url, &["m1"]), upstream("healthy", &healthy.base_url, &["m1"])],
        None,
    )
    .await;
    let res = post_chat(router.addr, json!({ "model": "m1", "stream": true, "messages": [] }), None).await;
    assert_eq!(res.status, 200);
    assert!(res.text().contains("first"), "expected first chunk, got: {}", res.text());
    sleep(Duration::from_millis(50)).await;
    assert_eq!(healthy.hits.load(Ordering::SeqCst), 0, "second upstream must not be retried after bytes sent");
    let entries = read_log(&router.log_path);
    assert_eq!(entries[0]["error"], "stream-interrupted-after-bytes");
    router.stop().await;
}

#[tokio::test]
async fn model_alias_mapping_rewrites_unknown_incoming_model() {
    let fake = spawn_fake(Behavior::Json {
        status: 200,
        payload: r#"{"echoModel":"__ECHO_MODEL__","choices":[]}"#.to_string(),
    })
    .await;
    let mut up = upstream("up1", &fake.base_url, &["real-model"]);
    up.model_alias.insert("app-model".to_string(), "real-model".to_string());
    let router = start_router(vec![up], None).await;
    let res = post_chat(router.addr, json!({ "model": "app-model", "messages": [] }), None).await;
    assert_eq!(res.status, 200);
    assert_eq!(res.json()["echoModel"], "real-model");
    let captured = fake.captured.lock().unwrap();
    assert_eq!(captured[0].body_json()["model"], "real-model");
    drop(captured);
    router.stop().await;
}

#[tokio::test]
async fn token_enforced_and_log_redaction() {
    let fake = spawn_fake(Behavior::Json { status: 200, payload: r#"{"choices":[]}"#.to_string() }).await;
    let mut up = upstream("up1", &fake.base_url, &["m1"]);
    up.api_key_command = Some(ApiKeyCommand::Argv(vec![
        "/bin/sh".to_string(),
        "-c".to_string(),
        "printf sk-fake-secret-value".to_string(),
    ]));
    let router = start_router(vec![up], Some("router-secret-token".to_string())).await;

    let unauthenticated = post_chat(router.addr, json!({ "model": "m1", "messages": [] }), None).await;
    assert_eq!(unauthenticated.status, 401);

    let res = post_chat(router.addr, json!({ "model": "m1", "messages": [] }), Some("Bearer router-secret-token")).await;
    assert_eq!(res.status, 200);

    // The upstream really received the resolved key...
    {
        let captured = fake.captured.lock().unwrap();
        assert_eq!(captured[0].header("authorization").as_deref(), Some("Bearer sk-fake-secret-value"));
    }
    // ...but neither secret reaches the log.
    let log_text = std::fs::read_to_string(&router.log_path).unwrap();
    assert!(!log_text.contains("router-secret-token"), "router token leaked to log");
    assert!(!log_text.contains("sk-fake-secret-value"), "upstream key leaked to log");
    assert!(!log_text.contains("Bearer"), "authorization value leaked to log");
    assert!(!log_text.to_ascii_lowercase().contains("authorization"), "authorization logged");
    router.stop().await;
}

#[tokio::test]
async fn extra_headers_and_request_metadata_injected_with_shared_session_id() {
    let fake = spawn_fake(Behavior::Json {
        status: 200,
        payload: r#"{"choices":[{"message":{"content":"ok"}}]}"#.to_string(),
    })
    .await;
    let mut up = upstream("shaped", &fake.base_url, &["m1"]);
    up.extra_headers.insert("User-Agent".to_string(), "test-agent/1.0".to_string());
    up.extra_headers.insert("x-affinity".to_string(), "$sessionId".to_string());
    up.request_metadata.insert("client_name".to_string(), json!("vibe_programmatic"));
    up.request_metadata.insert("call_source".to_string(), json!("vibe_code"));
    up.request_metadata.insert("session_id".to_string(), json!("$sessionId"));
    let router = start_router(vec![up], None).await;

    let res = post_chat(router.addr, json!({ "model": "m1", "messages": [{ "role": "user", "content": "hi" }] }), None).await;
    assert_eq!(res.status, 200);
    let captured = fake.captured.lock().unwrap();
    assert_eq!(captured[0].header("user-agent").as_deref(), Some("test-agent/1.0"));
    let body = captured[0].body_json();
    assert_eq!(body["metadata"]["client_name"], "vibe_programmatic");
    assert_eq!(body["metadata"]["call_source"], "vibe_code");
    let session = body["metadata"]["session_id"].as_str().unwrap();
    assert!(session.len() >= 32, "session id generated, got len {}", session.len());
    assert_eq!(captured[0].header("x-affinity").as_deref(), Some(session));
    drop(captured);
    router.stop().await;
}

#[tokio::test]
async fn health_ready_models_and_host_refusal() {
    let fake = spawn_fake(Behavior::Json {
        status: 200,
        payload: r#"{"object":"list","data":[{"id":"m1"},{"id":"m2"}]}"#.to_string(),
    })
    .await;
    let router = start_router(vec![upstream("up1", &fake.base_url, &["m1"])], None).await;

    let health = send_request(router.addr, "GET", "/health", &[], None, None).await;
    assert_eq!(health.status, 200);
    assert_eq!(health.json()["status"], "ok");

    let ready = send_request(router.addr, "GET", "/ready", &[], None, None).await;
    assert_eq!(ready.status, 200);
    assert_eq!(ready.json()["status"], "ready");
    assert_eq!(ready.json()["upstreams"][0], "up1");

    let models = send_request(router.addr, "GET", "/v1/models", &[], None, None).await;
    assert_eq!(models.status, 200);
    let ids: Vec<String> = models.json()["data"].as_array().map(|a| a.iter().filter_map(|m| m["id"].as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
    assert!(ids.iter().any(|i| i == "m1") && ids.iter().any(|i| i == "m2"), "models: {ids:?}");

    let foreign = send_request(router.addr, "GET", "/health", &[], None, Some("example.com")).await;
    assert_eq!(foreign.status, 403);

    let _ = json_body("{}");
    router.stop().await;
}
