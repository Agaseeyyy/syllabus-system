"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { streamText, tool, stepCountIs } = require("ai");
const { createOpenAI } = require("@ai-sdk/openai");
const { z } = require("zod");
const { atomicToolStream } = require("../src/modules/ai/llm/atomic-tool-stream");

test("tool execution waits for a complete bounded provider stream", async () => {
  for (const scenario of ["valid", "malformed", "ambiguous", "truncated", "oversized", "sparse", "aborted"]) {
    const executed = [];
    const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id: "r", object: "chat.completion.chunk", created: 1, model: "test", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
    const initialChunk = chunk({ tool_calls: [{ index: scenario === "sparse" ? 3 : 0, id: "call-a", type: "function", function: { name: "lookupBook", arguments: scenario === "sparse" ? '{"query":' : '{"query":"cpu"}' } }] });
    let body = initialChunk;
    if (scenario === "sparse") {
      body += chunk({ tool_calls: [{ index: 8, id: "call-b", type: "function", function: { name: "lookupBook", arguments: '{"query":' } }] });
      body += chunk({ tool_calls: [{ index: 8, function: { arguments: '"memory"}' } }] });
      body += chunk({ tool_calls: [{ index: 3, function: { arguments: '"cpu"}' } }] });
    }
    if (scenario === "malformed") body += chunk({ tool_calls: [{ function: { arguments: "invalid" } }] });
    if (scenario === "ambiguous") body += chunk({ tool_calls: [{ function: { arguments: '{"query":"wrong"}' } }] });
    if (scenario !== "truncated") body += chunk({}, "tool_calls") + "data: [DONE]\n\n";
    const abort = new AbortController();
    const provider = createOpenAI({ apiKey: "test", baseURL: "https://example.test", fetch: async (_url, init) => {
      if (scenario !== "aborted") return new Response(body, { headers: { "content-type": "text/event-stream" } });
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(initialChunk));
          init.signal.addEventListener("abort", () => controller.error(new DOMException("Aborted", "AbortError")), { once: true });
          abort.abort();
        },
      }), { headers: { "content-type": "text/event-stream" } });
    } });
    const result = streamText({ model: atomicToolStream(provider.chat("test"), scenario === "oversized" ? 20 : 100000), prompt: "search", abortSignal: abort.signal, maxRetries: 0, stopWhen: stepCountIs(1), tools: {
      lookupBook: tool({ inputSchema: z.object({ query: z.string() }), execute: async input => { executed.push(input); return "ok"; } }),
    } });
    const calls = [];
    let failed = false;
    try {
      for await (const part of result.fullStream) {
        if (part.type === "tool-call") calls.push({ id: part.toolCallId, input: part.input });
        if (part.type === "error") failed = true;
        if (part.type === "abort") failed = true;
      }
    } catch (_) { failed = true; }
    if (scenario === "sparse") {
      assert.equal(failed, false);
      assert.deepEqual(calls, [{ id: "call-a", input: { query: "cpu" } }, { id: "call-b", input: { query: "memory" } }]);
      assert.deepEqual(executed, [{ query: "cpu" }, { query: "memory" }]);
    } else if (scenario === "valid") {
      assert.equal(failed, false);
      assert.deepEqual(calls, [{ id: "call-a", input: { query: "cpu" } }]);
      assert.deepEqual(executed, [{ query: "cpu" }]);
    } else {
      assert.equal(failed, true, scenario);
      assert.deepEqual(executed, [], scenario);
    }
  }
});
