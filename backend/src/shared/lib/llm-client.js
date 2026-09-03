const { createOpenAI } = require("@ai-sdk/openai");

// Stall watchdog: abort streams that stop delivering data. Observed live:
// the proxy delivered ~4.5KB of one chunk response then went silent 7+ min
// with no client timeout anywhere, hanging full-syllabus generation forever
// (short section calls rarely live long enough to hit it). 90s without a
// single byte is never healthy (TTFT ~11s, inter-token gaps are ms) — fail
// the call into the existing retry budget instead of hanging unbounded.
const STALL_TIMEOUT_MS = Number(process.env.AI_STALL_TIMEOUT_MS) || 90000;

function withStallWatchdog(res, reqTs = Date.now()) {
  const body = res?.body;
  if (!body || typeof body.getReader !== "function") return res;
  const reader = body.getReader();
  let timer = null;
  const fail = (controller, err) => {
    clearTimeout(timer);
    try {
      reader.cancel("stall-timeout");
    } catch (_) {}
    try {
      controller.error(err);
    } catch (_) {}
  };
  const arm = (controller) => {
    clearTimeout(timer);
    timer = setTimeout(
      () => fail(controller, new Error(`LLM stream stalled: no data for ${STALL_TIMEOUT_MS}ms`)),
      STALL_TIMEOUT_MS,
    );
    if (timer.unref) timer.unref();
  };
  const stream = new ReadableStream({
    async start(controller) {
      arm(controller);
      try {
        let firstByte = true;
        for (;;) {
          const { done, value } = await reader.read();
          if (firstByte) {
            firstByte = false;
            // Time-to-first-byte per request: separates prefill-bound
            // (big inputs, slow proxy start) from stream-bound (long outputs).
            console.warn(`[llm-client] ttfb=${Date.now() - reqTs}ms`);
          }
          if (done) {
            clearTimeout(timer);
            controller.close();
            return;
          }
          arm(controller);
          controller.enqueue(value);
        }
      } catch (err) {
        fail(controller, err);
      }
    },
    cancel() {
      clearTimeout(timer);
      try {
        reader.cancel();
      } catch (_) {}
    },
  });
  return new Response(stream, { status: res.status, statusText: res.statusText, headers: res.headers });
}

function createInjectFetch(extraBody, jsonMode) {
  return async (url, init) => {
    try {
      if (
        init &&
        init.method === "POST" &&
        typeof init.body === "string" &&
        String(url).includes("/chat/completions")
      ) {
        const body = JSON.parse(init.body);
        if (extraBody && typeof extraBody === "object") {
          for (const [key, value] of Object.entries(extraBody)) {
            if (body[key] == null) {
              body[key] = value;
            } else if (
              typeof value === "object" &&
              value !== null &&
              typeof body[key] === "object" &&
              body[key] !== null &&
              !Array.isArray(value)
            ) {
              body[key] = { ...body[key], ...value };
            } else {
              body[key] = value;
            }
          }
        }
        if (jsonMode && !body.response_format) {
          body.response_format = { type: "json_object" };
          init = { ...init, body: JSON.stringify(body) };
        } else if (extraBody) {
          init = { ...init, body: JSON.stringify(body) };
        }
      }
    } catch (_) {}
    // Watchdog every chat call (not just body-injected ones): the observed
    // stall hit a plain single-shot chunk with no extraBody/jsonMode.
    const reqTs = Date.now();
    return withStallWatchdog(await fetch(url, init), reqTs);
  };
}

function getVercelModel(modelOptions) {
  const apiKey = process.env.LLM_API_KEY;
  const baseURL = process.env.CUSTOM_BASE_URL;
  const model = process.env.LLM_MODEL || "deepseek-chat";
  const url = baseURL || "https://api.deepseek.com/v1";

  // json_object is provider-specific — only reliably supported on DeepSeek-compatible hosts
  const jsonMode =
    process.env.AI_JSON_MODE === "on" ||
    (process.env.AI_JSON_MODE !== "off" && url.includes("api.deepseek.com"));

  const extraBody = modelOptions?.extraBody;
  // Always wrap fetch: body injection when needed, stall watchdog always.
  const fetch = createInjectFetch(extraBody, jsonMode);

  const client = createOpenAI({
    baseURL: url,
    apiKey: apiKey || "",
    // OpenAI-compatible mode avoids per-provider forks (DeepSeek, Ollama, LM Studio)
    compatibility: "compatible",
    ...(fetch ? { fetch } : {}),
  });

  return client.chat(model);
}

module.exports = { getVercelModel };
