"use strict";
// Direct LIVE planner verification (no generation job, no draft/proposal write):
// real catalog discovery + real judge through Mistral, catalog-assisted week
// scope, so the §66 first pass and the §113 relaxed second pass both run.
// Usage: DOTENV_CONFIG_PATH=backend/.env node test-records/adaptiverank/direct-live.cjs LABEL
require("dotenv/config");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const B = path.resolve(ROOT, "../../backend");
const { prisma } = require(path.join(B, "src/shared/lib/db"));
const { planWeeklyCitations } = require(path.join(B, "src/modules/ai/references/topic-citation-planner"));
const { buildTopicRequirements } = require(path.join(B, "src/modules/ai/references/plan-topics"));
const { createCatalogEvidenceStore } = require(path.join(B, "src/modules/ai/references/catalog-evidence-store"));
const { citationPolicy, defaultCitationRequest } = require(path.join(B, "src/modules/ai/references/citation-policy"));
const { createCitationAssessmentRun } = require(path.join(B, "src/modules/ai/references/citation-assessment-run"));
const { discoverCandidates } = require(path.join(B, "src/modules/book-lookup/lib/catalog-evidence"));
const { findBooksByVectorSimilarity } = require(path.join(B, "src/modules/book-lookup/embedding.repository"));
const { CATALOG_SOURCE_TAGS } = require(path.join(B, "src/modules/ai/references/constants"));

const LABEL = process.argv[2] || "D1";
const COLUMNS = { weekField: "time_frame", topicField: "content_area", referencesField: "references", careWeekField: null };
const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

(async () => {
  const cfg = await prisma.$queryRawUnsafe("SELECT * FROM ai_config WHERE id = 'default' LIMIT 1");
  const { model, baseUrl, apiKey } = cfg[0];
  const source = JSON.parse(fs.readFileSync(path.join(ROOT, "baseline-syllabus.json"), "utf8"));
  const proposal = JSON.parse(fs.readFileSync(path.join(ROOT, "baseline-proposal.json"), "utf8"));
  const rows = structuredClone(proposal.groups.find(g => g.targetSection === "learning_plan").changes);
  const courseSubject = { title: clean(source.contents?.course_title), code: clean(source.contents?.course_code), description: clean(source.contents?.course_description) };
  const POLICY = citationPolicy(defaultCitationRequest(), []);
  const requirements = buildTopicRequirements(rows, COLUMNS);
  const store = createCatalogEvidenceStore();
  const proposed = new Map();
  const declared = new Set();
  const t0 = Date.now();
  for (const req of requirements) {
    if (!["instructional", "assessment"].includes(req.classification) || !req.topics.length) continue;
    const lines = [...new Set(req.topics.map(t => t.text))];
    const authored = [req.headingContext, ...lines].filter(Boolean);
    const phrase = authored.join("; ").trim();
    const contextQuery = [courseSubject.title, courseSubject.code, req.headingContext, phrase].filter(Boolean).join(". ");
    const result = await discoverCandidates(phrase, { contextQuery, sourceTags: CATALOG_SOURCE_TAGS, excludeBookIds: [],
      limitPerPool: 5, chunkLimit: 3, vectorSearch: findBooksByVectorSimilarity });
    store.retain({ query: phrase, contextQuery, courseSubject, citationPolicy: POLICY,
      sourceTags: CATALOG_SOURCE_TAGS, yearFloor: null, result });
    for (const topic of req.topics) {
      declared.add(topic.annotationKey);
      proposed.set(topic.annotationKey, result.candidates.slice(0, 5));
    }
  }
  const discoveryMs = Date.now() - t0;
  const callModel = async ({ systemPrompt, syllabusPrompt, maxTokens, temperature }) => {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: [{ role: "system", content: systemPrompt }, { role: "user", content: syllabusPrompt }],
        temperature: temperature ?? 0, max_tokens: Math.min(maxTokens ?? 2000, 4000), response_format: { type: "json_object" } }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`model ${res.status}: ${text.slice(0, 200)}`);
    const body = JSON.parse(text);
    const raw = String(body.choices?.[0]?.message?.content ?? "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    return JSON.parse(raw);
  };
  const events = [];
  const run = createCitationAssessmentRun({});
  const outcome = await planWeeklyCitations(rows, COLUMNS, {
    requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
    citationPolicy: POLICY, courseSubject, catalogEvidence: store,
    assessmentRun: run, decisionCache: run.decisionCache, callModel,
    catalogAssisted: true, proposedBindings: proposed, declaredBindings: declared, annotationTransport: "ok",
    citationScope: "week", onEvent: (type, message) => events.push({ at: new Date().toISOString(), type, message: String(message) }),
  });
  const summary = {
    label: LABEL, at: new Date().toISOString(), model, discoveryMs, totalMs: Date.now() - t0,
    assessmentBudget: run.stats,
    relaxedEvents: events.filter(e => /Relaxed second-pass/.test(e.message)),
    allEvents: events,
    weekGap: outcome.summary.weekGapDiscovery ?? null,
    relaxed: outcome.summary.relaxedSecondPass ?? null,
    perWeek: outcome.mappings.map(m => ({ rowIndex: m.rowIndex, week: clean(rows[m.rowIndex]?.time_frame),
      status: m.status, sources: m.sources.map(s => s.title), gaps: m.gaps.map(g => g.reason) })),
  };
  fs.writeFileSync(path.join(ROOT, `${LABEL}-direct.json`), JSON.stringify(summary, null, 2));
  console.log("assessment", JSON.stringify(run.stats));
  console.log("relaxedEvents", JSON.stringify(summary.relaxedEvents.map(e => e.message), null, 2));
  console.log("relaxed", JSON.stringify(summary.relaxed));
  console.log("perWeek", JSON.stringify(summary.perWeek.map(w => ({ week: w.week, cites: w.sources.length }))));
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
