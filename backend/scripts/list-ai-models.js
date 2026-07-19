#!/usr/bin/env bun
// Lists the models each provider currently offers so you can populate the
// rotation lists (ORCHESTRATOR_MODELS / WORKER_MODELS). Providers meter quota
// per model, so rotating across several free models multiplies throughput.
//
// Usage: bun scripts/list-ai-models.js
//
// Only chat/generation-capable models are useful for rotation; embedding, TTS,
// whisper, guard and vision-only models are filtered out. Review the output and
// paste a comma list into .env, e.g.
//   WORKER_MODELS=llama-3.1-8b-instant,llama-3.3-70b-versatile

require("dotenv").config();

// Drop models that can't do plain text/JSON generation for our use case.
const EXCLUDE = /whisper|tts|guard|embed|vision|moderation|distil-whisper|playai|image|robotics|computer-use|omni|orpheus|allam|compound/i;

async function listGroq() {
  const key = process.env.WORKER_API_KEY?.split(",")[0]?.trim();
  const base = (process.env.WORKER_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, "");
  if (!key) return console.log("Groq: no WORKER_API_KEY set, skipping.");
  const res = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${key}` } });
  if (!res.ok) return console.log(`Groq: ${res.status} ${await res.text()}`);
  const ids = (await res.json()).data
    .map((m) => m.id)
    .filter((id) => !EXCLUDE.test(id))
    .sort();
  console.log("\nGroq chat models:\n  " + ids.join("\n  "));
  console.log("\n  WORKER_MODELS=" + ids.join(","));
}

async function listGoogle() {
  const key = process.env.ORCHESTRATOR_API_KEY?.split(",")[0]?.trim();
  if (!key) return console.log("Google: no ORCHESTRATOR_API_KEY set, skipping.");
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`);
  if (!res.ok) return console.log(`Google: ${res.status} ${await res.text()}`);
  const ids = (await res.json()).models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((id) => !EXCLUDE.test(id) && /gemma|gemini/.test(id))
    .sort();
  console.log("\nGoogle generateContent models:\n  " + ids.join("\n  "));
  console.log("\n  ORCHESTRATOR_MODELS=" + ids.join(","));
}

(async () => {
  await listGoogle().catch((e) => console.log("Google error:", e.message));
  await listGroq().catch((e) => console.log("Groq error:", e.message));
})();
