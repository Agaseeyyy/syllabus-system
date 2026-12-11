// Local OpenAI-compatible router: stands between the app and real providers
// so a dead/out-of-credit upstream can fall through to the next one.
// Loopback only, no dependencies (node:http + global fetch).
//
// Surface: POST /v1/chat/completions (streaming + non-streaming passthrough),
// GET /v1/models, GET /health, GET /ready.
// Fallthrough per upstream: transport error, 402, 5xx, first-byte timeout.
// Never retries after bytes have streamed to the client. Logs JSONL with no
// headers, bodies, or keys — ever.
import http from "node:http";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

const DEFAULT_MAX_BODY_BYTES = 32 * 1024 * 1024;
const DEFAULT_FIRST_BYTE_TIMEOUT_MS = 30000;

function timingSafeEqualString(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function resolveUpstreamModel(upstream, incomingModel) {
  if (Array.isArray(upstream.models) && upstream.models.includes(incomingModel)) return incomingModel;
  const alias = upstream.modelAlias?.[incomingModel];
  return alias || null;
}

function upstreamApiKey(upstream) {
  if (upstream.apiKeyEnv) return process.env[upstream.apiKeyEnv] || "";
  return upstream.apiKey || "";
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(body) });
  res.end(body);
}

function errorPayload(message, type = "server_error") {
  return { error: { message, type } };
}

export function createRouterServer(config = {}) {
  const upstreams = Array.isArray(config.upstreams) ? config.upstreams : [];
  const token = config.token || process.env.ROUTER_TOKEN || "";
  const maxBodyBytes = config.maxBodyBytes || DEFAULT_MAX_BODY_BYTES;
  const logPath = config.logPath || path.join(path.dirname(new URL(import.meta.url).pathname), "router.log.jsonl");

  function log(entry) {
    try {
      fs.appendFileSync(logPath, `${JSON.stringify(entry)}\n`);
    } catch {
      // Logging must never break routing.
    }
  }

  // Upstream keys resolve at runtime only: env var, an apiKeyCommand whose
  // stdout is the key (e.g. a keyring read — the value is never printed,
  // logged, or stored on disk), else the client's own Authorization.
  const keyCommandCache = new Map();
  function runKeyCommand(upstream) {
    const cacheKey = upstream.name || upstream.baseUrl;
    if (!keyCommandCache.has(cacheKey)) {
      const [bin, ...args] = upstream.apiKeyCommand;
      keyCommandCache.set(cacheKey, new Promise((resolve) => {
        execFile(bin, args, { timeout: 15000, maxBuffer: 4096 }, (error, stdout) => {
          resolve(error ? "" : String(stdout || "").trim());
        });
      }));
    }
    return keyCommandCache.get(cacheKey);
  }

  async function bearerFor(upstream, req) {
    let configured = upstreamApiKey(upstream);
    if (!configured && Array.isArray(upstream.apiKeyCommand) && upstream.apiKeyCommand.length) {
      configured = await runKeyCommand(upstream);
    }
    if (configured) return `Bearer ${configured}`;
    const presented = String(req?.headers?.authorization || "");
    return presented.toLowerCase().startsWith("bearer ") ? presented : "";
  }

  async function handleModels(req, res) {
    const startedAt = Date.now();
    const seen = new Set();
    const data = [];
    for (const upstream of upstreams) {
      try {
        const bearer = await bearerFor(upstream, req);
        const fetched = await fetch(`${upstream.baseUrl.replace(/\/$/, "")}/models`, {
          headers: bearer ? { authorization: bearer } : {},
          signal: AbortSignal.timeout(upstream.timeoutMs || 3000),
        });
        if (!fetched.ok) continue;
        const payload = await fetched.json().catch(() => null);
        for (const model of payload?.data ?? []) {
          if (model?.id && !seen.has(model.id)) {
            seen.add(model.id);
            data.push({ id: model.id, object: "model", owned_by: upstream.name || "unknown" });
          }
        }
      } catch {
        // Fall back to the configured union below.
      }
    }
    if (!data.length) {
      for (const upstream of upstreams) {
        for (const id of [...(upstream.models ?? []), ...Object.values(upstream.modelAlias ?? {})]) {
          if (!seen.has(id)) {
            seen.add(id);
            data.push({ id, object: "model", owned_by: upstream.name || "unknown" });
          }
        }
      }
    }
    log({ ts: new Date().toISOString(), path: "/v1/models", upstream: null, model: null, stream: false, status: 200, firstByteMs: Date.now() - startedAt, totalMs: Date.now() - startedAt });
    sendJson(res, 200, { object: "list", data });
  }

  async function handleChatCompletions(req, res) {
    const startedAt = Date.now();
    const chunks = [];
    let received = 0;
    let tooLarge = false;
    for await (const chunk of req) {
      received += chunk.length;
      if (received > maxBodyBytes) {
        tooLarge = true;
        break;
      }
      chunks.push(chunk);
    }
    if (tooLarge) {
      log({ ts: new Date().toISOString(), path: "/v1/chat/completions", upstream: null, model: null, stream: false, status: 413, firstByteMs: null, totalMs: Date.now() - startedAt, error: "request-too-large" });
      return sendJson(res, 413, errorPayload("request body too large", "invalid_request_error"));
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch {
      log({ ts: new Date().toISOString(), path: "/v1/chat/completions", upstream: null, model: null, stream: false, status: 400, firstByteMs: null, totalMs: Date.now() - startedAt, error: "invalid-json" });
      return sendJson(res, 400, errorPayload("request body is not valid JSON", "invalid_request_error"));
    }
    const incomingModel = typeof body.model === "string" ? body.model : "";
    const stream = body.stream === true;
    const fallthrough = [];
    let lastFailure = null;

    const resolving = upstreams
      .map(upstream => ({ upstream, resolvedModel: resolveUpstreamModel(upstream, incomingModel) }))
      .filter(entry => entry.resolvedModel);

    if (!resolving.length) {
      log({ ts: new Date().toISOString(), path: "/v1/chat/completions", upstream: null, model: incomingModel, upstreamModel: null, stream, status: 404, firstByteMs: null, totalMs: Date.now() - startedAt, fallthrough, error: "model-not-known" });
      return sendJson(res, 404, errorPayload(`model not found: ${incomingModel}`, "invalid_request_error"));
    }

    for (let index = 0; index < resolving.length; index += 1) {
      const { upstream, resolvedModel } = resolving[index];
      const isLastResolving = index === resolving.length - 1;
      const attemptStartedAt = Date.now();
      const timeoutMs = upstream.timeoutMs || config.firstByteTimeoutMs || DEFAULT_FIRST_BYTE_TIMEOUT_MS;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let upstreamRes;
      try {
        const bearer = await bearerFor(upstream, req);
        // Per-upstream wire shaping (e.g. the Vibe CLI's own header/metadata
        // shape): "$sessionId" placeholders become one fresh UUID per attempt,
        // shared by the x-affinity header and metadata.session_id.
        const sessionId = crypto.randomUUID();
        const fillPlaceholders = (value) => String(value).replaceAll("$sessionId", sessionId);
        const extraHeaders = Object.fromEntries(
          Object.entries(upstream.extraHeaders ?? {}).map(([name, value]) => [name, fillPlaceholders(value)]),
        );
        const outboundBody = { ...body, model: resolvedModel };
        if (upstream.requestMetadata) {
          const metadata = Object.fromEntries(
            Object.entries(upstream.requestMetadata).map(([name, value]) => [name, fillPlaceholders(value)]),
          );
          outboundBody.metadata = { ...(body.metadata ?? {}), ...metadata };
        }
        upstreamRes = await fetch(`${upstream.baseUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(bearer ? { authorization: bearer } : {}),
            ...extraHeaders,
          },
          body: JSON.stringify(outboundBody),
          signal: controller.signal,
        });
      } catch (error) {
        clearTimeout(timer);
        const reason = error?.name === "TimeoutError" || error?.name === "AbortError" ? "first-byte-timeout" : "transport-error";
        fallthrough.push({ upstream: upstream.name || null, reason });
        lastFailure = { status: 502, text: JSON.stringify(errorPayload("upstream unreachable")), contentType: "application/json" };
        continue;
      }
      const firstByteMs = Date.now() - attemptStartedAt;
      const status = upstreamRes.status;
      const fallthroughStatus = status === 402 || status >= 500;
      if (fallthroughStatus && !isLastResolving) {
        clearTimeout(timer);
        const reason = status === 402 ? "status-402" : `status-${status}`;
        fallthrough.push({ upstream: upstream.name || null, reason });
        lastFailure = { status, text: await upstreamRes.text().catch(() => ""), contentType: upstreamRes.headers.get("content-type") || "application/json" };
        continue;
      }

      if (stream && upstreamRes.body) {
        clearTimeout(timer);
        res.writeHead(status, {
          "content-type": upstreamRes.headers.get("content-type") || "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        });
        let sentBytes = false;
        let usage = null;
        let tail = "";
        let streamError = null;
        const decoder = new TextDecoder();
        try {
          for await (const chunk of upstreamRes.body) {
            sentBytes = true;
            tail = (tail + decoder.decode(chunk, { stream: true })).slice(-200000);
            const usageMatch = [...tail.matchAll(/"usage"\s*:\s*(\{[^{}]*\})/g)].at(-1);
            if (usageMatch) {
              try { usage = JSON.parse(usageMatch[1]); } catch { /* keep scanning */ }
            }
            res.write(chunk);
          }
        } catch {
          streamError = "stream-interrupted-after-bytes";
        }
        res.end();
        log({
          ts: new Date().toISOString(), path: "/v1/chat/completions", upstream: upstream.name || null,
          model: incomingModel, upstreamModel: resolvedModel, stream, status,
          firstByteMs, totalMs: Date.now() - startedAt, usage, sentBytes, fallthrough,
          ...(streamError ? { error: streamError } : {}),
        });
        return;
      }

      clearTimeout(timer);
      const text = await upstreamRes.text().catch(() => "");
      let usage = null;
      if (status >= 200 && status < 300) {
        try { usage = JSON.parse(text)?.usage ?? null; } catch { usage = null; }
      }
      log({
        ts: new Date().toISOString(), path: "/v1/chat/completions", upstream: upstream.name || null,
        model: incomingModel, upstreamModel: resolvedModel, stream, status,
        firstByteMs, totalMs: Date.now() - startedAt, usage, sentBytes: text.length > 0, fallthrough,
      });
      res.writeHead(status, { "content-type": upstreamRes.headers.get("content-type") || "application/json" });
      return res.end(text);
    }

    const failure = lastFailure || { status: 502, text: JSON.stringify(errorPayload("all upstreams failed")), contentType: "application/json" };
    log({
      ts: new Date().toISOString(), path: "/v1/chat/completions", upstream: null,
      model: incomingModel, upstreamModel: null, stream, status: failure.status,
      firstByteMs: null, totalMs: Date.now() - startedAt, fallthrough, error: "all-upstreams-failed",
    });
    res.writeHead(failure.status, { "content-type": failure.contentType });
    return res.end(failure.text);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const host = String(req.headers.host || "").split(":")[0].replace(/^\[|\]$/g, "");
      if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
        return sendJson(res, 403, errorPayload("loopback host required", "invalid_request_error"));
      }
      if (token) {
        const presented = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
        if (!presented || !timingSafeEqualString(presented, token)) {
          return sendJson(res, 401, errorPayload("unauthorized", "invalid_request_error"));
        }
      }
      const url = new URL(req.url || "/", "http://127.0.0.1");
      if (req.method === "GET" && url.pathname === "/health") return sendJson(res, 200, { status: "ok" });
      if (req.method === "GET" && url.pathname === "/ready") {
        return sendJson(res, 200, { status: "ready", upstreams: upstreams.map(upstream => upstream.name || null) });
      }
      if (req.method === "GET" && url.pathname === "/v1/models") return handleModels(req, res);
      if (req.method === "POST" && url.pathname === "/v1/chat/completions") return handleChatCompletions(req, res);
      return sendJson(res, 404, errorPayload("route not found", "invalid_request_error"));
    } catch {
      if (!res.headersSent) return sendJson(res, 500, errorPayload("internal router error"));
      return res.destroy();
    }
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const here = path.dirname(new URL(import.meta.url).pathname);
  const expandHome = (candidate) => (candidate === "~" || candidate.startsWith("~/")) && process.env.HOME ? path.join(process.env.HOME, candidate.slice(1)) : candidate;
  const configArgIndex = process.argv.findIndex((arg) => arg === "--config" || arg.startsWith("--config="));
  const configArg = configArgIndex >= 0
    ? (process.argv[configArgIndex].startsWith("--config=") ? process.argv[configArgIndex].slice("--config=".length) : process.argv[configArgIndex + 1] || "")
    : "";
  const candidates = [
    configArg,
    process.env.ROUTER_CONFIG || "",
    process.env.HOME ? path.join(process.env.HOME, ".config", "llm-router", "config.json") : "",
    path.join(here, "router.config.json"),
  ].map((candidate) => (candidate ? expandHome(candidate) : "")).filter(Boolean);
  const configPath = candidates.find((candidate) => fs.existsSync(candidate)) || candidates[candidates.length - 1];
  const fileConfig = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, "utf8")) : {};
  const port = Number(process.env.ROUTER_PORT || fileConfig.port || 18765);
  const server = createRouterServer({
    ...fileConfig,
    port,
    token: process.env.ROUTER_TOKEN || fileConfig.token || "",
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`llm-router listening on http://127.0.0.1:${port}/v1 (${(fileConfig.upstreams ?? []).length} upstream(s))`);
  });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 5000).unref();
    });
  }
}
