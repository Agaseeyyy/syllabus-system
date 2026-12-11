import http from "node:http";
import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRouterServer } from "./router.mjs";

const openServers = [];
function track(server) {
  openServers.push(server);
  return server;
}
async function listen(server) {
  track(server);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
}
async function fakeUpstream(handler) {
  const server = http.createServer(handler);
  const port = await listen(server);
  return { server, baseUrl: `http://127.0.0.1:${port}/v1` };
}
function readBody(req) {
  return new Promise(resolve => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => resolve(body ? JSON.parse(body) : {}));
  });
}
function jsonUpstream(payload) {
  return async (req, res) => {
    const parsed = await readBody(req);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ...payload, echoModel: parsed.model ?? null }));
  };
}
async function startRouter(upstreams, extra = {}) {
  const logPath = path.join(os.tmpdir(), `llm-router-test-${Date.now()}-${Math.random().toString(36).slice(2)}.jsonl`);
  const server = createRouterServer({ upstreams, logPath, ...extra });
  const port = await listen(server);
  return { server, base: `http://127.0.0.1:${port}`, logPath };
}
async function postChat(base, body, headers = {}) {
  return fetch(`${base}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}
function readLog(logPath) {
  return fs.readFileSync(logPath, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
}

test.afterEach(async () => {
  while (openServers.length) {
    const server = openServers.pop();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});

test("non-streaming passthrough with known model", async () => {
  const upstream = await fakeUpstream(jsonUpstream({ id: "chatcmpl-1", choices: [{ message: { role: "assistant", content: "hello" } }], usage: { total_tokens: 7 } }));
  const router = await startRouter([{ name: "up1", baseUrl: upstream.baseUrl, models: ["m1"], timeoutMs: 2000 }]);
  const res = await postChat(router.base, { model: "m1", messages: [{ role: "user", content: "hi" }] });
  assert.equal(res.status, 200);
  const payload = await res.json();
  assert.equal(payload.echoModel, "m1");
  assert.equal(payload.choices[0].message.content, "hello");
  const [entry] = readLog(router.logPath);
  assert.equal(entry.upstream, "up1");
  assert.equal(entry.usage.total_tokens, 7);
  assert.equal(entry.stream, false);
});

test("streaming passthrough forwards SSE chunks", async () => {
  let hits = 0;
  const upstream = await fakeUpstream(async (req, res) => {
    hits += 1;
    await readBody(req);
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write('data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n');
    res.write('data: {"choices":[{"delta":{"content":"lo"}}],"usage":{"total_tokens":3}}\n\n');
    res.end("data: [DONE]\n\n");
  });
  const router = await startRouter([{ name: "up1", baseUrl: upstream.baseUrl, models: ["m1"], timeoutMs: 2000 }]);
  const res = await postChat(router.base, { model: "m1", stream: true, messages: [{ role: "user", content: "hi" }] });
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.match(text, /Hel/);
  assert.match(text, /lo/);
  assert.match(text, /\[DONE\]/);
  assert.equal(hits, 1);
  const [entry] = readLog(router.logPath);
  assert.equal(entry.stream, true);
  assert.equal(entry.usage.total_tokens, 3);
});

test("fallback on 402 Payment Required", async () => {
  const billing = await fakeUpstream(async (req, res) => {
    await readBody(req);
    res.writeHead(402, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "Payment Required" } }));
  });
  const healthy = await fakeUpstream(jsonUpstream({ choices: [{ message: { content: "second" } }] }));
  const router = await startRouter([
    { name: "billing", baseUrl: billing.baseUrl, models: ["m1"], timeoutMs: 2000 },
    { name: "healthy", baseUrl: healthy.baseUrl, models: ["m1"], timeoutMs: 2000 },
  ]);
  const res = await postChat(router.base, { model: "m1", messages: [] });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).choices[0].message.content, "second");
  const [entry] = readLog(router.logPath);
  assert.equal(entry.upstream, "healthy");
  assert.deepEqual(entry.fallthrough, [{ upstream: "billing", reason: "status-402" }]);
});

test("fallback on first-byte timeout", async () => {
  const slow = await fakeUpstream(async (req, res) => {
    await readBody(req);
    await new Promise(resolve => setTimeout(resolve, 400));
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [] }));
  });
  const healthy = await fakeUpstream(jsonUpstream({ choices: [{ message: { content: "fast" } }] }));
  const router = await startRouter([
    { name: "slow", baseUrl: slow.baseUrl, models: ["m1"], timeoutMs: 80 },
    { name: "healthy", baseUrl: healthy.baseUrl, models: ["m1"], timeoutMs: 2000 },
  ]);
  const res = await postChat(router.base, { model: "m1", messages: [] });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).choices[0].message.content, "fast");
  const [entry] = readLog(router.logPath);
  assert.equal(entry.fallthrough[0].reason, "first-byte-timeout");
});

test("no fallback after bytes streamed to the client", async () => {
  let secondHits = 0;
  const broken = await fakeUpstream(async (req, res) => {
    await readBody(req);
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write('data: {"choices":[{"delta":{"content":"first"}}]}\n\n');
    setTimeout(() => res.socket?.destroy(), 30);
  });
  const healthy = await fakeUpstream(async (req, res) => {
    secondHits += 1;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [] }));
  });
  const router = await startRouter([
    { name: "broken", baseUrl: broken.baseUrl, models: ["m1"], timeoutMs: 2000 },
    { name: "healthy", baseUrl: healthy.baseUrl, models: ["m1"], timeoutMs: 2000 },
  ]);
  const res = await postChat(router.base, { model: "m1", stream: true, messages: [] });
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  const first = await reader.read();
  assert.match(new TextDecoder().decode(first.value), /first/);
  // Router ends the client stream cleanly on upstream interruption (EOF or
  // rejection both acceptable) — the invariant is no retry after bytes.
  try { await reader.read(); } catch { /* rejected stream is also fine */ }
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(secondHits, 0, "second upstream must not be retried after bytes sent");
  const [entry] = readLog(router.logPath);
  assert.equal(entry.error, "stream-interrupted-after-bytes");
});

test("model alias mapping rewrites unknown incoming model", async () => {
  const upstream = await fakeUpstream(jsonUpstream({ choices: [] }));
  const router = await startRouter([
    { name: "up1", baseUrl: upstream.baseUrl, models: ["real-model"], modelAlias: { "app-model": "real-model" }, timeoutMs: 2000 },
  ]);
  const res = await postChat(router.base, { model: "app-model", messages: [] });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).echoModel, "real-model");
});

test("log redaction: neither router token nor upstream key reaches the log; token enforced", async () => {
  process.env.FAKE_UPSTREAM_KEY = "sk-fake-secret-value";
  const upstream = await fakeUpstream(jsonUpstream({ choices: [] }));
  const router = await startRouter(
    [{ name: "up1", baseUrl: upstream.baseUrl, apiKeyEnv: "FAKE_UPSTREAM_KEY", models: ["m1"], timeoutMs: 2000 }],
    { token: "router-secret-token" },
  );
  const unauthenticated = await postChat(router.base, { model: "m1", messages: [] });
  assert.equal(unauthenticated.status, 401);
  const res = await postChat(router.base, { model: "m1", messages: [] }, { authorization: "Bearer router-secret-token" });
  assert.equal(res.status, 200);
  const logText = fs.readFileSync(router.logPath, "utf8");
  assert.ok(!logText.includes("router-secret-token"), "router token redacted from log");
  assert.ok(!logText.includes("sk-fake-secret-value"), "upstream key redacted from log");
  assert.ok(!logText.includes("authorization"), "no authorization header logged");
});

test("per-upstream extra headers and request metadata are injected with a shared session id", async () => {
  let seenHeaders = {};
  let seenBody = null;
  const upstream = await fakeUpstream(async (req, res) => {
    seenHeaders = req.headers;
    seenBody = await readBody(req);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "ok" } }] }));
  });
  const router = await startRouter([{
    name: "shaped",
    baseUrl: upstream.baseUrl,
    models: ["m1"],
    timeoutMs: 2000,
    extraHeaders: { "User-Agent": "test-agent/1.0", "x-affinity": "$sessionId" },
    requestMetadata: { client_name: "vibe_programmatic", call_source: "vibe_code", session_id: "$sessionId" },
  }]);
  const res = await postChat(router.base, { model: "m1", messages: [{ role: "user", content: "hi" }] });
  assert.equal(res.status, 200);
  assert.equal(seenHeaders["user-agent"], "test-agent/1.0");
  assert.equal(seenBody.metadata.client_name, "vibe_programmatic");
  assert.equal(seenBody.metadata.call_source, "vibe_code");
  assert.ok(seenBody.metadata.session_id.length >= 32, "session id generated");
  assert.equal(seenHeaders["x-affinity"], seenBody.metadata.session_id, "x-affinity shares the metadata session id");
});
