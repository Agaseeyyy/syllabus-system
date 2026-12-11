use serde_json::{json, Value};
use std::fs::OpenOptions;
use std::io::Write as _;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

/// ISO-8601 UTC timestamp without a date/time dependency.
/// Civil-from-days algorithm (Howard Hinnant), public domain formula.
pub fn iso8601_now() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let days = secs.div_euclid(86_400);
    let tod = secs.rem_euclid(86_400);
    let (hour, minute, second) = (tod / 3600, (tod % 3600) / 60, tod % 60);
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

/// JSONL logger. Entries are built only from the explicit fields below:
/// status/timing/model names/usage numbers and fallthrough reason codes.
/// No headers, bodies, Authorization values, or API keys are ever passed
/// in (see the redaction test). Logging failures are swallowed so routing
/// never breaks because of the log.
pub struct Logger {
    file: Mutex<Option<std::fs::File>>,
}

impl Logger {
    pub fn new(path: &PathBuf) -> Self {
        let file = (|| -> Option<std::fs::File> {
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            OpenOptions::new().create(true).append(true).open(path).ok()
        })();
        Logger { file: Mutex::new(file) }
    }

    pub fn log(&self, entry: Value) {
        let mut guard = match self.file.lock() {
            Ok(g) => g,
            Err(_) => return,
        };
        if let Some(f) = guard.as_mut() {
            let _ = writeln!(f, "{entry}");
        }
    }
}

/// One log record. Both the Node router's field names (`ts`, `stream`,
/// `firstByteMs`, ...) and the snake_case spellings (`timestamp`,
/// `streaming`, `first_byte_ms`, ...) are emitted so consumers written
/// against either contract work unchanged.
#[allow(clippy::too_many_arguments)]
pub fn entry(
    path: &str,
    upstream: Option<&str>,
    model: Option<&str>,
    upstream_model: Option<&str>,
    stream: bool,
    status: u16,
    first_byte_ms: Option<u128>,
    total_ms: u128,
    usage: Option<Value>,
    sent_bytes: bool,
    fallthrough: &[(Option<String>, String)],
    error: Option<&str>,
) -> Value {
    let ts = iso8601_now();
    let fallthrough_json: Vec<Value> = fallthrough
        .iter()
        .map(|(u, r)| json!({ "upstream": u, "reason": r }))
        .collect();
    let last_reason = fallthrough.last().map(|(_, r)| r.as_str());
    let mut obj = json!({
        "ts": ts.clone(),
        "timestamp": ts,
        "path": path,
        "upstream": upstream,
        "model": model,
        "upstreamModel": upstream_model,
        "upstream_model": upstream_model,
        "stream": stream,
        "streaming": stream,
        "status": status,
        "firstByteMs": first_byte_ms,
        "first_byte_ms": first_byte_ms,
        "totalMs": total_ms,
        "total_ms": total_ms,
        "usage": usage,
        "sentBytes": sent_bytes,
        "sent_bytes": sent_bytes,
        "fallthrough": fallthrough_json,
        "fallthrough_reason": last_reason,
    });
    if let Some(e) = error {
        obj["error"] = json!(e);
    }
    obj
}

/// Extract the last `"usage": {...}` object from (possibly partial) SSE/JSON
/// text. Flat-object scan with brace counting; sufficient for OpenAI usage
/// objects, which are flat numeric objects.
pub fn extract_usage(text: &str) -> Option<Value> {
    let mut best: Option<Value> = None;
    let bytes = text.as_bytes();
    let mut i = 0;
    while i + 7 <= bytes.len() {
        if &bytes[i..i + 7] == b"\"usage\"" {
            let mut j = i + 7;
            while j < bytes.len() && (bytes[j] == b':' || bytes[j] == b' ' || bytes[j] == b'\t') {
                j += 1;
            }
            if j < bytes.len() && bytes[j] == b'{' {
                let start = j;
                let mut depth = 0i32;
                let mut in_str = false;
                let mut esc = false;
                while j < bytes.len() {
                    let c = bytes[j];
                    if in_str {
                        if esc {
                            esc = false;
                        } else if c == b'\\' {
                            esc = true;
                        } else if c == b'"' {
                            in_str = false;
                        }
                    } else if c == b'"' {
                        in_str = true;
                    } else if c == b'{' {
                        depth += 1;
                    } else if c == b'}' {
                        depth -= 1;
                        if depth == 0 {
                            if let Ok(v) = serde_json::from_slice::<Value>(&bytes[start..=j]) {
                                best = Some(v);
                            }
                            break;
                        }
                    }
                    j += 1;
                }
                i = j;
                continue;
            }
        }
        i += 1;
    }
    best
}
