const { createOpenAI } = require("@ai-sdk/openai");
const { createOpenAICompatible } = require("@ai-sdk/openai-compatible");

// Stall watchdog: abort streams that stop delivering data.
// During live tests, the proxy stopped sending data after 4.5 KB and stalled for over 7 minutes.
// Full syllabus generation stopped indefinitely because no client timeout existed.
// A 90-second delay without data indicates a stalled connection.
// Abort the call so the existing retry logic can recover.
const STALL_TIMEOUT_MS = Number(process.env.AI_STALL_TIMEOUT_MS) || 90000;
// Pre-header deadline: the stall watchdog only covers established streams.
// Upstream queueing can delay response headers for minutes.
// Observed TTFB values reached 5s, 30s, 71s, and 161s on one relay.
// Abort calls that exceed 120 seconds so the normal retry budget can recover.
const TTFB_TIMEOUT_MS = Number(process.env.AI_TTFB_TIMEOUT_MS) || 120000;

// Parallel tiers use a shorter deadline. Free or low-cost relays queue concurrent
// requests instead of serving them. Detect and degrade blocked concurrent calls
// faster than single calls.
let ttfbTimeoutOverrideMs = null;
function setTtfbTimeoutOverride(ms) {
  ttfbTimeoutOverrideMs = ms;
}
function effectiveTtfbTimeoutMs() {
  return ttfbTimeoutOverrideMs ?? TTFB_TIMEOUT_MS;
}

function withStallWatchdog(res, reqTs = Date.now(), onFirstByte = null) {
  const body = res?.body;
  if (!body || typeof body.getReader !== "function") return res;
  const reader = body.getReader();
  let timer = null;
  const fail = (controller, err) => {
    clearTimeout(timer);
    // reader.cancel() returns a promise. If the socket closed, the call rejects.
    // Catch the rejection to prevent an unhandled error from stopping the process.
    try {
      const cancelled = reader.cancel("stall-timeout");
      if (cancelled && typeof cancelled.catch === "function") cancelled.catch(() => {});
    } catch (_) {}
    try {
      controller.error(err);
    } catch (_) {}
  };
  const arm = (controller) => {
    clearTimeout(timer);
    timer = setTimeout(
      () => fail(controller, new Error(`LLM stream stalled: no data received for ${STALL_TIMEOUT_MS}ms`)),
      STALL_TIMEOUT_MS,
    );
    if (timer.unref) timer.unref();
  };
  const stream = new ReadableStream({
    async start(controller) {
      arm(controller);
      try {
        let firstByte = true;
        let chunks = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (firstByte) {
            firstByte = false;
            // Time-to-first-byte per request separates prompt-processing delays from stream delays.
            console.warn(`[llm-client] ttfb=${Date.now() - reqTs}ms`);
            try {
              onFirstByte?.();
            } catch (_) {}
          }
          if (done) {
            clearTimeout(timer);
            // §138 Phase 1 — close the measured gap that forced §137 to
            // extrapolate total LLM time from the TTFB/stream ratio. Only
            // timing and a chunk COUNT are logged: no prompt/response content,
            // so there are no secrets to mask here.
            console.warn(`[llm-client] total=${Date.now() - reqTs}ms chunks=${chunks}`);
            controller.close();
            return;
          }
          chunks++;
          arm(controller);
          controller.enqueue(value);
        }
      } catch (err) {
        fail(controller, err);
      }
    },
    cancel() {
      clearTimeout(timer);
      // Prevent unhandled rejections if the socket is already closed.
      try {
        const cancelled = reader.cancel();
        if (cancelled && typeof cancelled.catch === "function") cancelled.catch(() => {});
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
    // Monitor every chat request. A stalled stream can occur on standard single requests.
    const reqTs = Date.now();
    const ttfbCtrl = new AbortController();
    const ttfbMs = effectiveTtfbTimeoutMs();
    const ttfbTimer = setTimeout(
      () => ttfbCtrl.abort(new Error(`LLM TTFB timeout: no response received for ${ttfbMs}ms`)),
      ttfbMs,
    );
    if (ttfbTimer.unref) ttfbTimer.unref();
    const signal = init?.signal ? AbortSignal.any([init.signal, ttfbCtrl.signal]) : ttfbCtrl.signal;
    try {
      const res = await fetch(url, { ...init, signal });
      return withStallWatchdog(res, reqTs, () => clearTimeout(ttfbTimer));
    } catch (err) {
      clearTimeout(ttfbTimer);
      throw err;
    }
  };
}

function createConfiguredModel({ apiKey, baseURL, model, provider }, modelOptions) {
  const url = baseURL || "https://api.deepseek.com/v1";
  // json_object is provider-specific. Only DeepSeek-compatible hosts support it reliably.
  const jsonMode =
    process.env.AI_JSON_MODE === "on" ||
    (process.env.AI_JSON_MODE !== "off" && url.includes("api.deepseek.com"));

  const extraBody = modelOptions?.extraBody;
  // Wrap fetch to inject request bodies and monitor stream timeouts.
  const fetch = createInjectFetch(extraBody, jsonMode);

  const isOpenAI = /(^|\.)api\.openai\.com\//.test(url);
  if (isOpenAI) {
    return createOpenAI({
      baseURL: url,
      apiKey: apiKey || "",
      compatibility: "compatible",
      ...(fetch ? { fetch } : {}),
    }).chat(model);
  }

  // OpenAI-compatible providers such as Mistral stream thinking parts as
  // content arrays. The dedicated provider normalizes those parts to text and
  // reasoning; createOpenAI's compatible flag does not.
  return createOpenAICompatible({
    name: provider || "openai-compatible",
    baseURL: url,
    apiKey: apiKey || "",
    ...(fetch ? { fetch } : {}),
  }).chatModel(model);
}

/**
 * Describe a resolved ai-sdk chat model for the job-event panel without ever
 * exposing credentials. Derives the base URL from the model's own `config.url`
 * (the same object the SDK uses to make requests), so the description cannot
 * drift from the endpoint that actually served a run. The provider is the SDK
 * provider factory id (e.g. "openai.chat" for the compatible host), not the
 * admin dropdown label.
 * @param {object} model - model returned by getVercelModel / getDatabaseConfiguredModel
 * @returns {{modelId: string, baseUrl: string, provider: string}}
 */
function describeModel(model) {
  let baseUrl = "";
  try {
    const url = model?.config?.url;
    if (typeof url === "function") baseUrl = String(url({ path: "/chat/completions" }) ?? "").replace(/\/chat\/completions\/?$/, "");
  } catch (_) {}
  return {
    modelId: String(model?.modelId ?? process.env.LLM_MODEL ?? "unknown"),
    baseUrl,
    provider: String(model?.provider ?? "unknown"),
  };
}

function getVercelModel(modelOptions) {
  return createConfiguredModel({
    apiKey: process.env.LLM_API_KEY || "",
    baseURL: process.env.CUSTOM_BASE_URL,
    model: process.env.LLM_MODEL || "deepseek-chat",
    provider: process.env.LLM_PROVIDER,
  }, modelOptions);
}

async function getDatabaseConfiguredModel(modelOptions) {
  const { prisma } = require("./db");
  let config;
  try {
    config = await prisma.aiConfig.findUnique({
      where: { id: "default" },
      select: { model: true, baseUrl: true, apiKey: true, provider: true },
    });
  } catch (error) {
    throw new Error("Could not read the AI model configuration from the database.", { cause: error });
  }
  if (!config?.model?.trim()) {
    throw new Error("No AI model is configured in the database.");
  }
  return createConfiguredModel({
    apiKey: config.apiKey || "",
    baseURL: config.baseUrl || undefined,
    model: config.model.trim(),
    provider: config.provider,
  }, modelOptions);
}

module.exports = { getVercelModel, getDatabaseConfiguredModel, describeModel, setTtfbTimeoutOverride, withStallWatchdog };
