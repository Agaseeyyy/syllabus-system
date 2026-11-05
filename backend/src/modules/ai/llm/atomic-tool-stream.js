"use strict";

const { wrapLanguageModel } = require("ai");

// Hold one provider step until it completes: the SDK otherwise may execute a
// tool call before a later malformed chunk invalidates the same response.
function atomicToolStream(model, maxBytes = 4 * 1024 * 1024) {
  return wrapLanguageModel({ model, middleware: {
    specificationVersion: "v4",
    wrapStream: async ({ doStream }) => {
      const result = await doStream();
      const reader = result.stream.getReader();
      const parts = [];
      let bytes = 0;
      let finished = false;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value.type === "error") throw new Error("LLM provider stream contained an error");
          bytes += Buffer.byteLength(JSON.stringify(value));
          if (bytes > maxBytes) throw new Error("LLM tool stream exceeded buffer limit");
          if (value.type === "finish") {
            if (!["stop", "tool-calls"].includes(value.finishReason?.unified)) throw new Error("LLM tool stream did not complete");
            finished = true;
          }
          parts.push(value);
        }
        if (!finished) throw new Error("LLM tool stream ended before completion");
      } catch (error) {
        try { await reader.cancel(); } catch (_) {}
        throw error;
      } finally {
        reader.releaseLock();
      }
      return { ...result, stream: new ReadableStream({ start(controller) { for (const part of parts) controller.enqueue(part); controller.close(); } }) };
    },
  } });
}

module.exports = { atomicToolStream };
