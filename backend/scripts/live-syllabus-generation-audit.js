"use strict";

// Read-only live comparison of full syllabus generation across model configs.
// Uses the saved draft as context, but suppresses durable proposal writes and
// the suggestion cache in this process. AI configuration in the database and
// syllabus contents are never changed.
//
// Usage:
//   node scripts/live-syllabus-generation-audit.js [syllabusId]
// Optional environment:
//   SYLLABUS_AUDIT_MODELS=ur/deepseek-v3.1,ur/deepseek-v4.1-flash,cx/gpt-6-luna-xhigh
//   SYLLABUS_AUDIT_REPEATS=3
//   SYLLABUS_AUDIT_OUTPUT=/absolute/path/to/results

const { config } = require("dotenv");
const path = require("node:path");
const fs = require("node:fs");
const { createWriteStream } = fs;
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { once } = require("node:events");
const os = require("node:os");

config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const DEFAULT_MODELS = ["ur/deepseek-v3.1", "ur/deepseek-v4.1-flash", "cx/gpt-6-luna-xhigh"];
const preflightOnly = process.argv.includes("--preflight");
const smokeOnly = process.argv.includes("--smoke");
const syllabusId = process.argv.slice(2).find((arg) => !arg.startsWith("--")) || "cmvykpsj0000qdwseryje304i";
const models = (process.env.SYLLABUS_AUDIT_MODELS || DEFAULT_MODELS.join(","))
  .split(",")
  .map((model) => model.trim())
  .filter(Boolean);
const repeats = Math.max(1, Number.parseInt(process.env.SYLLABUS_AUDIT_REPEATS || "3", 10) || 3);
const pauseBetweenRunsMs = Math.max(0, Number.parseInt(process.env.SYLLABUS_AUDIT_PAUSE_MS || "15000", 10) || 0);
const runTimeoutMs = Math.max(60_000, Number.parseInt(process.env.SYLLABUS_AUDIT_RUN_TIMEOUT_MS || "900000", 10) || 900_000);
const outputDir = process.env.SYLLABUS_AUDIT_OUTPUT || path.resolve(__dirname, "../../.jcode-scratch/live-syllabus-audit");
const auditRunId = new Date().toISOString().replace(/[:.]/g, "-");
const latestAuditPath = path.join(outputDir, "live-syllabus-generation-audit.json");
let activePrisma = null;
let originalFetchForCleanup = null;
let activeRunState = null;
const auditAbortController = new AbortController();

function textFromNode(node) {
  if (node.nodeName === "#text") return node.value || "";
  return (node.childNodes || []).map(textFromNode).join("");
}

function shortError(error) {
  return String(error?.message || error || "Unknown error").split("\n")[0].slice(0, 500);
}

function plainText(value) {
  return textFromNode(require("parse5").parseFragment(String(value || ""))).replace(/\s+/g, " ").trim();
}

function normalize(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function jaccard(left, right) {
  const a = new Set(left);
  const b = new Set(right);
  const union = new Set([...a, ...b]);
  if (union.size === 0) return 1;
  let intersection = 0;
  for (const value of a) if (b.has(value)) intersection += 1;
  return Number((intersection / union.size).toFixed(3));
}

function completionSummary(body) {
  let returnedModel = null;
  let usage = null;
  const finishReasons = [];
  const returnedToolCalls = [];
  const errors = [];
  const records = String(body || "").split(/\r?\n/).flatMap((line) => {
    if (!line.startsWith("data:")) return [];
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return [];
    try { return [JSON.parse(data)]; } catch { return []; }
  });
  for (const record of records) {
    if (record.error) errors.push(shortError(record.error.message || record.error));
    returnedModel ||= record.model || null;
    if (record.usage) usage = record.usage;
    for (const choice of record.choices || []) {
      if (choice.finish_reason) finishReasons.push(choice.finish_reason);
      for (const toolCall of choice.delta?.tool_calls || choice.message?.tool_calls || []) {
        const name = toolCall.function?.name;
        if (name) returnedToolCalls.push({ name, id: toolCall.id ?? null, arguments: toolCall.function?.arguments ?? null });
      }
    }
  }
  return {
    returnedModel,
    finishReasons: [...new Set(finishReasons)],
    returnedToolCalls,
    errors,
    usage: usage ? {
      inputTokens: usage.prompt_tokens ?? usage.input_tokens ?? null,
      outputTokens: usage.completion_tokens ?? usage.output_tokens ?? null,
      totalTokens: usage.total_tokens ?? null,
      reasoningTokens: usage.completion_tokens_details?.reasoning_tokens ?? null,
    } : null,
  };
}

function requestToolNames(tools) {
  if (Array.isArray(tools)) return tools.map((entry) => entry.function?.name).filter(Boolean);
  return Object.keys(tools || {});
}

function collectItems(value) {
  const text = String(value || "");
  if (/<\/?(?:li|p|div|h[1-6]|br|ul|ol)\b/i.test(text)) {
    const { parseFragment } = require("parse5");
    const root = parseFragment(text);
    const lines = [];
    let line = "";
    const flush = () => { if (line.trim()) lines.push(line.trim()); line = ""; };
    const visit = (node) => {
      const block = ["li", "p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "br"].includes(node.tagName);
      if (block) flush();
      if (node.nodeName === "#text") line += node.value;
      for (const child of node.childNodes || []) visit(child);
      if (node.tagName === "a") {
        const href = node.attrs?.find((attribute) => attribute.name === "href")?.value;
        if (href && !line.includes(href)) line += ` ${href}`;
      }
      if (block) flush();
    };
    visit(root);
    flush();
    return lines.flatMap((item) => item.split("\n")).map((item) => item.trim()).filter((item) => item.length > 20);
  }
  return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 20);
}

function contentTokens(value) {
  if (Array.isArray(value)) return value.flatMap(contentTokens);
  if (value && typeof value === "object") {
    return Object.entries(value)
      .filter(([key]) => !key.startsWith("_") && key !== "referenceEvidence")
      .flatMap(([, nested]) => contentTokens(nested));
  }
  if (typeof value !== "string" && typeof value !== "number") return [];
  const text = typeof value === "string" ? textFromNode(require("parse5").parseFragment(value)) : String(value);
  return normalize(text).split(/\s+/).filter(Boolean);
}

function summarizeGeneratedOutput(suggestion, structure) {
  const sanitizeValue = (value) => {
    if (Array.isArray(value)) return value.map(sanitizeValue);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value)
        .filter(([key]) => key !== "referenceEvidence" && key !== "referenceEvidenceBundle" && key !== "evidence")
        .map(([key, nested]) => [key, sanitizeValue(nested)]));
    }
    return value;
  };
  const allowed = new Set([...(structure.variables || []), ...(structure.loops || [])].map((entry) => entry.name));
  return Object.fromEntries(Object.entries(suggestion || {}).filter(([key]) => allowed.has(key)).map(([key, value]) => [key, sanitizeValue(value)]));
}

function promptForGeneration(params) {
  if (params.signal.aborted) return Promise.reject(params.signal.reason ?? new Error("Audit run aborted."));
  return params.aiService.generateSyllabusSuggestion(params.request);
}

function restoreRunPatches(runState) {
  if (!runState) return;
  const { proposalService, cache, references, originalProposalPersist, originalCacheGet, originalCacheSet, originalCreateLookupBookTool, originalFetch, configuredEnvironment } = runState;
  if (proposalService) proposalService.persistProposal = originalProposalPersist;
  if (cache) {
    cache.getCachedFinalSuggestion = originalCacheGet;
    cache.setCachedFinalSuggestion = originalCacheSet;
  }
  if (references) references.createLookupBookTool = originalCreateLookupBookTool;
  if (originalFetch) global.fetch = originalFetch;
  if (configuredEnvironment) {
    for (const [key, value] of Object.entries(configuredEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  activePrisma = null;
  originalFetchForCleanup = null;
  activeRunState = null;
}

function compareList(left, right) {
  const a = new Set(left);
  const b = new Set(right);
  return {
    leftCount: a.size,
    rightCount: b.size,
    overlapCount: [...a].filter((value) => b.has(value)).length,
    leftOnly: [...a].filter((value) => !b.has(value)),
    rightOnly: [...b].filter((value) => !a.has(value)),
    jaccard: jaccard([...a], [...b]),
  };
}

function summarizeSuggestion(suggestion, structure, lockedFields, referenceKey, catalogEntries) {
  const { learningPlanColumnRoles } = require("../src/modules/templates");
  const { editableVariableNames, editableLoops, lockedFieldNames } = require("../src/modules/templates");
  const { matchesFormattedCitation, isCitationForTitle } = require("../src/modules/ai/references/citation-matching");
  const { bibliographyIds, assessCitationCell } = require("./audit-citation-matching");
  const { lookupEntries = [], databaseEntries = [] } = catalogEntries || {};
  const entries = [...(structure.variables || []), ...(structure.loops || [])];
  const planEntry = structure.loops?.find((entry) => entry.semantic?.confirmed && entry.semantic.role === "learning_plan");
  const planColumns = planEntry ? learningPlanColumnRoles(planEntry) : {};
  const locked = lockedFieldNames({ lockedFields });
  const expectedKeys = [...editableVariableNames(structure, locked), ...editableLoops(structure, locked).map((entry) => entry.name)];
  const planRows = Array.isArray(suggestion?.[planEntry?.name]) ? suggestion[planEntry.name] : [];
  const bibliography = collectItems(suggestion?.[referenceKey]);
  const bookCitations = bibliography.filter((line) => /\b(?:19|20)\d{2}\b|biblionumber=\d+|doi\.org/i.test(line));
  const matchingBooks = bookCitations.map((line) => ({
    line,
    lookupEntry: lookupEntries.find((candidate) =>
      (candidate.link && /biblionumber=\d+/.test(candidate.link) && line.includes(candidate.link.match(/biblionumber=\d+/)[0])) ||
      (candidate.citation && matchesFormattedCitation(line, candidate)),
    ) || null,
    databaseEntry: databaseEntries.find((candidate) =>
      (candidate.link && /biblionumber=\d+/.test(candidate.link) && line.includes(candidate.link.match(/biblionumber=\d+/)[0])) ||
      (candidate.citation && matchesFormattedCitation(line, candidate)),
    ) || null,
  }));
  const groundedBooks = matchingBooks.filter((book) => book.lookupEntry || book.databaseEntry);
  // Resolve each catalog citation independently; the published grouped field
  // also carries websites and tool labels that are not catalog book records.
  const retrievedEntries = [...lookupEntries, ...databaseEntries];
  const listedCatalogBooks = retrievedEntries.filter((entry) =>
    entry.citation && entry.catalogOrigin === "lookupBook" && bibliography.some((line) => matchesFormattedCitation(line, entry)),
  );
  const bibliographyTitles = [...new Set(bookCitations.map((line) => {
    const entry = [...lookupEntries, ...databaseEntries].find((candidate) => candidate.citation && matchesFormattedCitation(line, candidate));
    return normalize(entry?.title || line);
  }))];
  const planReferences = planRows.map((row) => plainText(row?.[planColumns.referencesField]));
  const listedIds = bibliographyIds(suggestion?.[referenceKey]);
  const citationChecks = planRows.map(row => assessCitationCell(row?.[planColumns.referencesField], listedIds));
  const applicableChecks = citationChecks.filter(check => check.applicable);
  const planReferenceMatches = planReferences.map((line) => line ? listedCatalogBooks.find((book) => isCitationForTitle(line, book.title)) : null);
  const planReferenceLookupMatches = planReferences.map((line) => line ? lookupEntries.find((book) => isCitationForTitle(line, book.title)) : null);
  const planReferenceDatabaseMatches = planReferences.map((line) => line ? databaseEntries.find((book) => isCitationForTitle(line, book.title)) : null);
  const planFields = (planEntry?.fields || []).map((field) => field.name);
  const blankPlanCells = Object.fromEntries(planFields.map((field) => [field,
    planRows.filter((row) => !plainText(row?.[field])).length,
  ]));
  const topicTexts = planRows.map((row) => plainText(row?.[planColumns.topicField])).filter(Boolean);
  const timeFrames = planRows.map((row) => plainText(row?.[planColumns.weekField])).filter(Boolean);
  const identifiedBook = (book) => book.lookupEntry || book.databaseEntry;
  const kohaCount = groundedBooks.filter((book) => identifiedBook(book).isKoha).length;
  const supplementaryCount = groundedBooks.filter((book) => !identifiedBook(book).isKoha).length;
  const uniqueBookLines = new Set(matchingBooks.filter((book) => identifiedBook(book)).map((book) => normalize(identifiedBook(book).title)));

  return {
    expectedOutputKeys: expectedKeys,
    missingOutputKeys: expectedKeys.filter((key) => !Object.hasOwn(suggestion || {}, key)),
    returnedOutputKeys: Object.keys(suggestion || {}),
    planRows: planRows.length,
    blankPlanCells,
    blankPlanReferenceCells: planReferences.filter((line) => !line).length,
    populatedPlanReferenceCells: planReferences.filter(Boolean).length,
    planCellsMatchingAdditionalReferences: applicableChecks.filter(check => check.ids.length && !check.missing.length).length,
    planCellsUnmatchedToAdditionalReferences: applicableChecks.filter(check => !check.ids.length || check.missing.length).length,
    planCellsMatchingLookupBookResults: planReferenceLookupMatches.filter(Boolean).length,
    planCellsFromLookupResultsButOmittedFromAdditionalReferences: planReferenceLookupMatches.filter((book, index) => book && !planReferenceMatches[index]).length,
    planCellsMatchingDatabaseButNotLookupResults: planReferenceDatabaseMatches.filter((book, index) => book && !planReferenceLookupMatches[index]).length,
    planCellsWithNoCatalogMatch: planReferences.filter((line, index) => line && !planReferenceLookupMatches[index] && !planReferenceDatabaseMatches[index]).length,
    planCitationCoveragePct: applicableChecks.length
      ? Number((applicableChecks.filter(check => check.ids.length && !check.missing.length).length / applicableChecks.length * 100).toFixed(1))
      : 0,
    planCitationConsistency: planRows.map((row, index) => ({
      timeFrame: String(row?.[planColumns.weekField] || ""),
      topic: String(row?.[planColumns.topicField] || ""),
      citation: planReferences[index],
      matchedBookTitle: planReferenceMatches[index]?.title ?? null,
      citationIds: citationChecks[index].ids,
      missingCitationIds: citationChecks[index].missing,
      lookupBookTitle: planReferenceLookupMatches[index]?.title ?? null,
      databaseBookTitle: planReferenceDatabaseMatches[index]?.title ?? null,
      hasEvidenceMetadata: Boolean(row?.referenceEvidence),
    })),
    duplicatePlanTopics: topicTexts.length - new Set(topicTexts.map(normalize)).size,
    planCellsWithEvidenceMetadata: planRows.filter((row) => row?.referenceEvidence).length,
    learningPlanTopics: topicTexts,
    learningPlanTimeFrames: timeFrames,
    additionalReferenceBookEntries: bookCitations.length,
    uniqueCatalogMatchedAdditionalReferenceBooks: uniqueBookLines.size,
    catalogMatchedAdditionalReferenceEntries: groundedBooks.length,
    lookupBookMatchedAdditionalReferenceEntries: matchingBooks.filter((book) => book.lookupEntry).length,
    databaseOnlyMatchedAdditionalReferenceEntries: matchingBooks.filter((book) => !book.lookupEntry && book.databaseEntry).length,
    kohaAdditionalReferenceEntries: kohaCount,
    supplementaryAdditionalReferenceEntries: supplementaryCount,
    unmatchedAdditionalReferenceEntries: bookCitations.length - groundedBooks.length,
    bookCitationsWithCatalogIdentity: groundedBooks.map((book) => {
      const entry = identifiedBook(book);
      return { title: entry.title, refId: entry.refId, koha: entry.isKoha, year: entry.year, catalogOrigin: book.lookupEntry ? "lookupBook" : "database-only" };
    }),
    planReferencesWithoutCatalogMatch: planReferences.filter((line, index) => line && !planReferenceMatches[index]),
    referenceSectionBookEntries: bookCitations.length,
    additionalReferenceEntries: bibliography,
    planReferenceCells: planReferences,
    referenceTitlesForComparison: bibliographyTitles,
  };
}

async function main() {
  await fs.promises.mkdir(outputDir, { recursive: true, mode: 0o700 });
  try { await fs.promises.chmod(outputDir, 0o700); } catch {}
  const { prisma } = require("../src/shared/lib/db");
  activePrisma = prisma;
  const originalDatabaseConfig = await prisma.aiConfig.findUnique({ where: { id: "default" }, select: { provider: true, model: true, baseUrl: true, apiKey: true, updatedAt: true } });
  if (!originalDatabaseConfig?.baseUrl || !originalDatabaseConfig.apiKey) {
    throw new Error("A database AiConfig row with baseUrl and apiKey is required. This audit does not read AI credentials from .env.");
  }
  const aiConfig = originalDatabaseConfig;
  const baselineUserCount = await prisma.user.count();

  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: {
      id: true, status: true, archived: true, updatedAt: true, standardsSnapshot: true,
      contents: true, selectedProgramOutcomes: true, template: { select: { structure: true, lockedFields: true } },
      courses: { select: { title: true, courseCode: true } },
    },
  });
  if (!syllabus) throw new Error(`Syllabus ${syllabusId} was not found.`);
  if (syllabus.archived || !["DRAFT", "REVISION"].includes(syllabus.status)) throw new Error(`Syllabus ${syllabusId} is not an editable draft.`);
  if (!syllabus.template?.structure) throw new Error(`Syllabus ${syllabusId} has no parsed template structure.`);
  if (preflightOnly) {
    const plan = syllabus.template.structure.loops?.find((entry) => entry.semantic?.confirmed && entry.semantic.role === "learning_plan");
    console.log(JSON.stringify({
      preflight: "PASS",
      availableMemoryMb: Math.round(os.freemem() / 1024 / 1024),
      syllabus: { id: syllabus.id, status: syllabus.status, updatedAt: syllabus.updatedAt.toISOString(), course: syllabus.courses },
      configuredModel: aiConfig.model,
      relayOrigin: new URL(aiConfig.baseUrl).origin,
      configSource: "database-aiConfig",
      models,
      repeats,
      planEntry: plan ? { key: plan.name, fields: plan.fields.map((field) => ({ name: field.name, role: field.semantic?.role })) } : null,
      selectedProgramOutcomeCount: syllabus.selectedProgramOutcomes?.length ?? 0,
      warning: "Full comparative run was not started.",
    }, null, 2));
    await prisma.$disconnect();
    return;
  }
  if (smokeOnly) {
    await prisma.$disconnect();
    console.log("[audit] smoke preflight passed; no syllabus generation was started.");
    return;
  }
  if (Math.round(os.freemem() / 1024 / 1024) < 350) {
    throw new Error(`Only ${Math.round(os.freemem() / 1024 / 1024)} MiB of free memory is available. Stop other jobs and rerun; no syllabus generation was started.`);
  }

  // Keep model switching local to this script process. Do not call the admin
  // update API or write to AiConfig: the configured value remains untouched.
  const configuredEnvironment = {
    CUSTOM_BASE_URL: process.env.CUSTOM_BASE_URL,
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    LLM_MODEL: process.env.LLM_MODEL,
  };
  process.env.CUSTOM_BASE_URL = aiConfig.baseUrl;
  process.env.LLM_API_KEY = aiConfig.apiKey;
  if (aiConfig.provider) process.env.LLM_PROVIDER = aiConfig.provider;
  const configuredDatabaseModel = process.env.LLM_MODEL;
  // Generation also routes through the module's own protected /api/v1 API:
  // the local Qoder proxy URL must be resolved from the same DB config.
  process.env.SYLLABUS_AUDIT_RELAY_BASE_URL = aiConfig.baseUrl;
  process.env.SYLLABUS_AUDIT_RELAY_API_KEY = aiConfig.apiKey;
  process.env.SYLLABUS_AUDIT_MODEL_BASE_URL = aiConfig.baseUrl;

  const runMetrics = { apiRequests: [], toolExecutions: [], suppressedProposalWrites: 0 };
  let pendingResponseSummaries = [];
  const originalFetch = global.fetch;
  originalFetchForCleanup = originalFetch;
  global.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input?.url || String(input);
    const modelBase = process.env.SYLLABUS_AUDIT_MODEL_BASE_URL.replace(/\/+$/, "");
    if (url === `${modelBase}/models`) {
      const headers = new Headers(init?.headers || {});
      headers.set("Authorization", `Bearer ${process.env.SYLLABUS_AUDIT_RELAY_API_KEY}`);
      return originalFetch(url, { ...init, headers });
    }
  if (url === `${modelBase}/chat/completions` && typeof init?.body === "string") {
      const requestBody = JSON.parse(init.body);
      const targetFetch = originalFetch;
      const record = {
        model: requestBody.model || null,
        path: new URL(url).pathname,
        stream: requestBody.stream === true,
        toolNames: requestToolNames(requestBody.tools),
        inputCharacters: (requestBody.messages || []).reduce((total, message) => total + String(message.content || "").length, 0),
        maxOutputTokens: requestBody.max_tokens ?? requestBody.max_completion_tokens ?? null,
        startedAt: new Date().toISOString(),
        bodyCharacters: 0,
        errors: [],
      };
      const started = Date.now();
      const headers = new Headers(init.headers || {});
      const relayKey = process.env.SYLLABUS_AUDIT_RELAY_API_KEY;
      if (relayKey) headers.set("Authorization", `Bearer ${relayKey}`);
      const endpoint = url;
      try {
        const response = await targetFetch(endpoint, { ...init, headers });
        record.status = response.status;
        record.actualModel = response.headers.get("x-omniroute-model") || null;
        record.actualProvider = response.headers.get("x-omniroute-provider") || null;
        record.routeClass = response.headers.get("x-omniroute-route-class") || null;
        record.cooldown = response.headers.get("retry-after") || response.headers.get("x-omniroute-local-cooldown") || null;
        record.headersMs = Date.now() - started;
        runMetrics.apiRequests.push(record);
        record.responseBodyConsumedByAiSdk = true;
        const capture = response.clone().text().then((body) => {
          record.bodyCharacters = body.length;
          if (response.ok) Object.assign(record, completionSummary(body));
          else {
            let payload;
            try { payload = JSON.parse(body); } catch {}
            record.errors.push(payload?.error?.message || payload?.message || body.slice(0, 300));
          }
        }).catch((error) => { record.responseCaptureError = error?.message || String(error); });
        pendingResponseSummaries.push(capture);
        return response;
      } catch (error) {
        record.error = error?.message || String(error);
        record.headersMs = Date.now() - started;
        runMetrics.apiRequests.push(record);
        throw error;
      }
    }
    if (!url.includes("/chat/completions") || typeof init?.body !== "string") return originalFetch(input, init);
    let requestBody;
    try { requestBody = JSON.parse(init.body); } catch { return originalFetch(input, init); }
    const record = {
      model: requestBody.model || null,
      path: (() => { try { return new URL(url).pathname; } catch { return null; } })(),
      stream: requestBody.stream === true,
      toolNames: requestToolNames(requestBody.tools),
      inputCharacters: (requestBody.messages || []).reduce((total, message) => total + String(message.content || "").length, 0),
        maxOutputTokens: requestBody.max_tokens ?? requestBody.max_completion_tokens ?? null,
        startedAt: new Date().toISOString(),
        bodyCharacters: 0,
        errors: [],
    };
    const started = Date.now();
    try {
      const response = await originalFetch(input, init);
      record.status = response.status;
      record.actualModel = response.headers.get("x-omniroute-model") || null;
      record.actualProvider = response.headers.get("x-omniroute-provider") || null;
      record.routeClass = response.headers.get("x-omniroute-route-class") || null;
      record.cooldown = response.headers.get("retry-after") || response.headers.get("x-omniroute-local-cooldown") || null;
      record.headersMs = Date.now() - started;
      runMetrics.apiRequests.push(record);
      record.responseBodyConsumedByAiSdk = true;
      const capture = response.clone().text().then((body) => {
          record.bodyCharacters = body.length;
          if (response.ok) Object.assign(record, completionSummary(body));
          else {
            let payload;
            try { payload = JSON.parse(body); } catch {}
            record.errors.push(payload?.error?.message || payload?.message || body.slice(0, 300));
          }
        }).catch((error) => { record.responseCaptureError = error?.message || String(error); });
      pendingResponseSummaries.push(capture);
      return response;
    } catch (error) {
      record.error = error?.message || String(error);
      record.headersMs = Date.now() - started;
      runMetrics.apiRequests.push(record);
      throw error;
    }
  };

  // A standalone full run normally persists a review proposal. This audit is
  // not an instructor action, so suppress that one write at the service seam.
  const suggestionCache = require("../src/modules/ai/generation/suggestion-cache");
  const proposalService = require("../src/modules/ai/generation/proposal-service");
  const originalProposalPersist = proposalService.persistProposal;
  const auditCache = suggestionCache;
  const originalCacheGet = auditCache.getCachedFinalSuggestion;
  const originalCacheSet = auditCache.setCachedFinalSuggestion;
  activeRunState = { proposalService, cache: auditCache, references: null, originalProposalPersist, originalCacheGet, originalCacheSet, originalFetch, configuredEnvironment };
  auditCache.getCachedFinalSuggestion = () => undefined;
  auditCache.setCachedFinalSuggestion = () => {};
  const references = require("../src/modules/ai/references");
  const originalCreateLookupBookTool = references.createLookupBookTool;
  const { parseCatalogEntries } = references;
  proposalService.persistProposal = async (proposal) => {
    runMetrics.suppressedProposalWrites += 1;
    return proposal;
  };

  references.createLookupBookTool = (...args) => {
    const definition = originalCreateLookupBookTool(...args);
      const execute = definition.execute;
      return {
        ...definition,
        execute: async (input) => {
        const started = Date.now();
        const call = { query: input?.query || "", sourceTags: input?.sourceTags || null, startedAt: new Date().toISOString() };
        try {
          const output = await execute(input);
          const books = parseCatalogEntries([typeof output === "string" ? output : JSON.stringify(output)]);
          call.durationMs = Date.now() - started;
          call.returnedRecords = books.length;
          call.kohaRecords = books.filter((book) => book.isKoha).length;
          call.error = typeof output === "string" && /^(?:Error|CATALOG SEARCH.*unavailable)/i.test(output) ? output.slice(0, 240) : undefined;
          call.catalogResults = typeof output === "string" ? output : JSON.stringify(output);
          runMetrics.toolExecutions.push(call);
          return output;
        } catch (error) {
          call.durationMs = Date.now() - started;
          call.error = error?.message || String(error);
          runMetrics.toolExecutions.push(call);
          throw error;
        }
      },
    };
  };
  activeRunState.references = references;
  activeRunState.originalCreateLookupBookTool = originalCreateLookupBookTool;

  const aiService = require("../src/modules/ai");
  const previousAudit = fs.existsSync(latestAuditPath) ? JSON.parse(await fs.promises.readFile(latestAuditPath, "utf8")) : null;
  const records = [];
  const loadDatabaseCitationEntries = async (suggestion, structure) => {
    const { Prisma } = require("../src/shared/lib/db");
    const { formatCatalogBooks } = require("../src/modules/ai/references/catalog-format");
    const { parseCatalogEntries, normalizeTitle } = require("../src/modules/ai/references/citation-matching");
    const { learningPlanColumnRoles } = require("../src/modules/templates");
    const plan = structure.loops?.find((entry) => entry.semantic?.confirmed && entry.semantic.role === "learning_plan");
    const planRows = Array.isArray(suggestion?.[plan?.name]) ? suggestion[plan.name] : [];
    const planReferences = planRows.map((row) => String(row?.[learningPlanColumnRoles(plan).referencesField] || ""));
    const titles = [...new Set(planReferences.map((line) => normalizeTitle(plainText(line))).filter(Boolean))];
    if (!titles.length) return [];
    const where = titles.map((title) => Prisma.sql`LOWER(title) LIKE ${`%${title}%`}`);
    const rows = await prisma.$queryRaw(Prisma.sql`SELECT id FROM book WHERE ${Prisma.join(where, " OR ")}`);
    if (!rows.length) return [];
    let books = await prisma.book.findMany({ where: { id: { in: rows.map((row) => row.id) } }, include: { authors: true } });
    if (titles.length <= 20) {
      const titlePredicates = titles.map((title) => Prisma.sql`LOWER(title) LIKE ${`%${title}%`}`);
      const titleRows = await prisma.$queryRaw(Prisma.sql`SELECT id FROM book WHERE ${Prisma.join(titlePredicates, " OR ")}`);
      if (titleRows.length) {
        const titleBooks = await prisma.book.findMany({ where: { id: { in: titleRows.map((row) => row.id) } }, include: { authors: true } });
        books = [...new Map([...books, ...titleBooks].map((book) => [book.id, book])).values()];
      }
    }
    return parseCatalogEntries([formatCatalogBooks(books)]).map((entry) => ({ ...entry, catalogOrigin: "database" }));
  };
  for (const model of models) {
    for (let repeat = 1; repeat <= repeats; repeat += 1) {
      const memoryBeforeRunMb = Math.round(os.freemem() / 1024 / 1024);
      process.env.LLM_MODEL = model;
      runMetrics.apiRequests = [];
      runMetrics.toolExecutions = [];
      runMetrics.suppressedProposalWrites = 0;
      pendingResponseSummaries = [];
      const warnings = [];
      const events = [];
      const startedAt = Date.now();
      const warn = console.warn;
      const info = console.info;
      console.warn = (...parts) => { warnings.push(parts.map(String).join(" ").slice(0, 500)); warn(...parts); };
      console.info = (...parts) => { warnings.push(parts.map(String).join(" ").slice(0, 500)); info(...parts); };
      console.log(`[audit] START model=${model} repeat=${repeat}/${repeats} course=${syllabus.courses.courseCode} ${syllabus.courses.title}`);
      let result = null;
      let error = null;
      const signal = AbortSignal.any([AbortSignal.timeout(runTimeoutMs), auditAbortController.signal]);
      try {
        result = await promptForGeneration({ aiService, signal, request: {
          syllabusId: syllabus.id,
          mode: "full",
          currentContents: structuredClone(syllabus.contents || {}),
          withBookLookup: true,
          actorId: "read-only-model-audit",
          baseUpdatedAt: syllabus.updatedAt.toISOString(),
          standardsRevision: syllabus.standardsSnapshot?.revision ?? undefined,
    requestId: `audit-${randomUUID()}`,
          signal,
          onProgress: (progress) => console.log(`[audit] progress ${JSON.stringify(progress)}`),
          onEvent: (type, message) => events.push({ type, message: String(message || "").slice(0, 240) }),
        } });
      } catch (caught) {
        error = { message: caught?.message || String(caught), reasonCode: caught?.reasonCode || caught?.status || null };
      } finally {
        console.warn = warn;
        console.info = info;
        if (configuredDatabaseModel === undefined) delete process.env.LLM_MODEL;
        else process.env.LLM_MODEL = configuredDatabaseModel;
      }
      await Promise.allSettled(pendingResponseSummaries);
      const suggestion = result?.suggestion || null;
      const toolCatalogEntries = parseCatalogEntries(runMetrics.toolExecutions.map((call) => call.catalogResults || ""))
        .map((entry) => ({ ...entry, catalogOrigin: "lookupBook" }));
      const referenceKey = [
        ...(syllabus.template.structure.variables || []),
        ...(syllabus.template.structure.loops || []),
      ].find((entry) => entry.semantic?.confirmed && entry.semantic.role === "references" && entry.resourceContent !== "tools")?.name;
      const toolStepCalls = runMetrics.apiRequests.reduce((total, request) => total + (request.finishReasons?.filter((reason) => reason === "tool_calls").length ?? 0), 0);
      const returnedToolCalls = runMetrics.apiRequests.flatMap((request) => request.returnedToolCalls || []);
      const databaseCatalogEntries = suggestion ? await loadDatabaseCitationEntries(suggestion, syllabus.template.structure) : [];
      const entriesByIdentity = new Map();
      for (const entry of [...toolCatalogEntries, ...databaseCatalogEntries]) {
        entriesByIdentity.set(entry.link || entry.refId || entry.title, entry);
      }
      const catalogEntries = [...entriesByIdentity.values()];
      const quality = suggestion ? summarizeSuggestion(suggestion, syllabus.template.structure, syllabus.template.lockedFields, referenceKey, {
        lookupEntries: toolCatalogEntries,
        databaseEntries: databaseCatalogEntries,
      }) : null;
      const record = {
        syllabusId: syllabus.id,
        course: syllabus.courses,
        model,
        repeat,
        ok: !error,
        elapsedMs: Date.now() - startedAt,
        error,
      aborted: Boolean(signal.aborted),
        generationMode: result?.mode ?? "full",
        proposalSuppressed: runMetrics.suppressedProposalWrites,
        proposalGroupCount: result?.proposal?.groups?.length ?? 0,
        memoryBeforeRunMb,
        memoryAfterRunMb: Math.round(os.freemem() / 1024 / 1024),
        embeddingCachePresentAfterRun: fs.existsSync(path.join(os.homedir(), ".cache", "huggingface", "hub", "models--Xenova--all-MiniLM-L6-v2")),
        apiRequests: runMetrics.apiRequests.map((request) => ({ ...request, errors: request.errors?.map(shortError) ?? [] })),
        toolExecutions: runMetrics.toolExecutions.map(({ catalogResults, ...execution }) => execution),
        toolResultSummary: runMetrics.toolExecutions.map((execution) => ({ query: execution.query, returnedRecords: execution.returnedRecords, kohaRecords: execution.kohaRecords, durationMs: execution.durationMs, error: execution.error ?? null })),
        toolStepCalls,
        returnedToolCalls,
        databaseCitationEntries: databaseCatalogEntries.length,
        suppressedProposalWrites: runMetrics.suppressedProposalWrites,
        events,
        warnings: warnings.filter((line) => /chunk |lookup|references|grounding|align|retry|degrad|invalid|failed|error|quality/i.test(line)).slice(-50),
        quality,
        generatedContents: suggestion ? summarizeGeneratedOutput(suggestion, syllabus.template.structure) : null,
        rawObservation: {
          referenceKey,
          planAlignmentLogs: warnings.filter((line) => /plan references aligned|plan weeks with no cited-book match/i.test(line)).slice(-10),
          groundingLogs: warnings.filter((line) => /grounding gaps remain|references repaired|tool budget exhausted|chunk attempt .* failed/i.test(line)).slice(-10),
        },
      };
      records.push(record);
      const partialFile = path.join(outputDir, `live-syllabus-generation-audit-${auditRunId}.partial.json`);
      try { await writePartialProgress(partialFile, { auditRunId, createdAt: new Date().toISOString(), syllabusId, models, repeats, records }); }
      catch (writeError) { console.warn(`[audit] failed to write partial report: ${writeError.message}`); }
      console.log(`[audit] DONE model=${model} repeat=${repeat}/${repeats} ok=${record.ok} elapsed=${record.elapsedMs}ms planRows=${quality?.planRows ?? "n/a"} blankPlanRefs=${quality?.blankPlanReferenceCells ?? "n/a"} references=${quality?.referenceSectionBookEntries ?? "n/a"} apiCalls=${record.apiRequests.length} bookExecutions=${record.toolExecutions.length}${error ? ` error=${error.message}` : ""}`);
      if (pauseBetweenRunsMs > 0 && (repeat < repeats || model !== models.at(-1))) await delay(pauseBetweenRunsMs);
    }
  }

  const comparisons = [];
  for (const model of models) {
    const runs = records.filter((record) => record.model === model && record.ok && record.quality);
    for (let left = 0; left < runs.length; left += 1) {
      for (let right = left + 1; right < runs.length; right += 1) {
        comparisons.push({
          model,
          runs: [runs[left].repeat, runs[right].repeat],
          learningPlanTopics: compareList(runs[left].quality.learningPlanTopics.map(normalize), runs[right].quality.learningPlanTopics.map(normalize)),
          additionalReferenceTitles: compareList(runs[left].quality.referenceTitlesForComparison, runs[right].quality.referenceTitlesForComparison),
          wholeSyllabusTokens: compareList(contentTokens(runs[left].generatedContents), contentTokens(runs[right].generatedContents)),
          sectionTokenJaccards: Object.fromEntries([...new Set([...Object.keys(runs[left].generatedContents), ...Object.keys(runs[right].generatedContents)])].map((key) => [
            key,
            jaccard(contentTokens(runs[left].generatedContents[key]), contentTokens(runs[right].generatedContents[key])),
          ])),
          planRows: [runs[left].quality.planRows, runs[right].quality.planRows],
          blankPlanReferenceCells: [runs[left].quality.blankPlanReferenceCells, runs[right].quality.blankPlanReferenceCells],
          bookEntries: [runs[left].quality.additionalReferenceBookEntries, runs[right].quality.additionalReferenceBookEntries],
        });
      }
    }
  }
  let reportResult;
  try {
    reportResult = await writeAuditReports(outputDir, records, { auditRunId, syllabus, aiConfig, models, repeats, comparisons, previousAudit });
  } catch (reportError) {
    console.error(`[audit] final report write failed: ${shortError(reportError)}`);
    await writeAuditSnapshot(path.join(outputDir, `live-syllabus-generation-audit-${auditRunId}.jsonl`), { records });
    reportResult = { jsonPath: null, rawPath: path.join(outputDir, `live-syllabus-generation-audit-${auditRunId}.jsonl`), summary: null };
  }
  const partialFile = path.join(outputDir, `live-syllabus-generation-audit-${auditRunId}.partial.json`);
  await fs.promises.unlink(partialFile).catch(() => {});
  console.log(`[audit] results=${reportResult.jsonPath ?? "not written"} raw=${reportResult.rawPath}`);
  if (reportResult.summary) console.log(`[audit] report=${reportResult.jsonPath} summary=${JSON.stringify(reportResult.summary)}`);
  await verifyAuditSafety(prisma, originalDatabaseConfig, syllabus, baselineUserCount);
  if (models.every((model) => records.filter((record) => record.model === model && record.ok).length < repeats)) {
    await clearLocalEmbeddingModelCache();
  }
  await prisma.$disconnect();
  restoreRunPatches(activeRunState);
  activeRunState = null;
}

async function verifyAuditSafety(prisma, originalDatabaseConfig, syllabus, baselineUserCount) {
  const [configAfterAudit, syllabusAfterAudit, auditProposalCount, auditUser, userCount] = await Promise.all([
    prisma.aiConfig.findUnique({ where: { id: "default" }, select: { provider: true, model: true, baseUrl: true, apiKey: true, updatedAt: true } }),
    prisma.syllabus.findUnique({ where: { id: syllabus.id }, select: { updatedAt: true, status: true, archived: true } }),
    prisma.syllabusAiUpdate.count({ where: { actorId: "read-only-model-audit", syllabusId: syllabus.id } }),
    prisma.user.findUnique({ where: { id: "read-only-model-audit" }, select: { id: true } }),
    prisma.user.count(),
  ]);
  const configUnchanged = originalDatabaseConfig?.provider === configAfterAudit?.provider &&
    originalDatabaseConfig?.model === configAfterAudit?.model &&
    originalDatabaseConfig?.baseUrl === configAfterAudit?.baseUrl &&
    Boolean(originalDatabaseConfig?.apiKey) === Boolean(configAfterAudit?.apiKey) &&
    originalDatabaseConfig?.updatedAt?.getTime() === configAfterAudit?.updatedAt?.getTime();
  const syllabusUnchanged = syllabusAfterAudit?.updatedAt?.getTime() === syllabus.updatedAt.getTime() &&
    syllabusAfterAudit?.status === syllabus.status && syllabusAfterAudit?.archived === syllabus.archived;
  if (!configUnchanged) throw new Error("The database AI configuration changed during the audit.");
  if (!syllabusUnchanged) throw new Error("The source syllabus changed during the audit.");
  if (auditProposalCount !== 0) throw new Error(`Read-only audit unexpectedly stored ${auditProposalCount} proposals.`);
  if (auditUser || userCount !== baselineUserCount) throw new Error("Read-only audit unexpectedly changed the user table.");
  console.log("[audit] confirmed DB config/draft unchanged and zero durable audit proposals");
}

function clearLocalEmbeddingModelCache() {
  // This is a bounded external model-cache folder, not user data. Clear only
  // the specific embedding model cache to reclaim memory/disk after a failed run.
  const cachePath = path.join(os.homedir(), ".cache", "huggingface", "hub", "models--Xenova--all-MiniLM-L6-v2");
  if (fs.existsSync(cachePath)) fs.rmSync(cachePath, { recursive: true, force: true });
}

async function readPreviousAudit(outputPath) {
  if (!fs.existsSync(outputPath)) return null;
  return JSON.parse(await fs.promises.readFile(outputPath, "utf8"));
}

async function writePartialProgress(outputPath, snapshot) {
  const tempPath = `${outputPath}.${process.pid}.tmp`;
  await fs.promises.writeFile(tempPath, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
  await fs.promises.rename(tempPath, outputPath);
}

async function writeAuditSnapshot(outputPath, snapshot) {
  const tempPath = `${outputPath}.${process.pid}.tmp`;
  const stream = createWriteStream(tempPath, { flags: "w", mode: 0o600 });
  for (const record of snapshot.records) {
    if (!stream.write(`${JSON.stringify(record)}\n`)) await once(stream, "drain");
  }
  stream.end();
  await once(stream, "close");
  await fs.promises.rename(tempPath, outputPath);
}

async function writeAuditReports(outputDirPath, records, { auditRunId, syllabus, aiConfig, models, repeats, comparisons, previousAudit }) {
  const rawPath = path.join(outputDirPath, `live-syllabus-generation-audit-${auditRunId}.jsonl`);
  const jsonPath = path.join(outputDirPath, `live-syllabus-generation-audit-${auditRunId}.json`);
  await writeAuditSnapshot(rawPath, { records });
  const successful = records.filter((record) => record.ok && record.quality);
  const successfulByModel = models.map((model) => ({
    model,
    count: successful.filter((record) => record.model === model).length,
  }));
  const perModel = Object.fromEntries(models.map((model) => {
    const modelRuns = records.filter((record) => record.model === model);
    const goodRuns = modelRuns.filter((record) => record.ok && record.quality);
    const attempts = modelRuns.map((record) => ({ repeat: record.repeat, ok: record.ok, error: record.error?.message ?? null, elapsedSeconds: Number((record.elapsedMs / 1000).toFixed(1)) }));
    const errors = modelRuns.flatMap((record) => [record.error?.message, ...record.apiRequests.flatMap((request) => request.errors || [])].filter(Boolean));
    const errorCounts = Object.fromEntries([...new Set(errors)].map((message) => [message, errors.filter((value) => value === message).length]));
    const requestTokens = modelRuns.flatMap((record) => record.apiRequests.map((request) => request.usage?.inputTokens ?? 0));
    const outputTokens = modelRuns.flatMap((record) => record.apiRequests.map((request) => request.usage?.outputTokens ?? 0));
    return [model, {
      attemptedRuns: modelRuns.length,
      successfulRuns: goodRuns.length,
      failedRuns: modelRuns.filter((record) => !record.ok).length,
      attempts,
      averageElapsedSeconds: goodRuns.length ? Number((goodRuns.reduce((sum, record) => sum + record.elapsedMs, 0) / goodRuns.length / 1000).toFixed(1)) : null,
      averageLearningPlanRows: goodRuns.length ? Number((goodRuns.reduce((sum, record) => sum + record.quality.planRows, 0) / goodRuns.length).toFixed(2)) : null,
      averageBlankPlanReferenceCells: goodRuns.length ? Number((goodRuns.reduce((sum, record) => sum + record.quality.blankPlanReferenceCells, 0) / goodRuns.length).toFixed(2)) : null,
      averagePlanCitationCoveragePct: goodRuns.length ? Number((goodRuns.reduce((sum, record) => sum + record.quality.planCitationCoveragePct, 0) / goodRuns.length).toFixed(1)) : null,
      averageLookupBookCalls: goodRuns.length ? Number((goodRuns.reduce((sum, record) => sum + record.toolExecutions.length, 0) / goodRuns.length).toFixed(2)) : null,
      averageApiCalls: goodRuns.length ? Number((goodRuns.reduce((sum, record) => sum + record.apiRequests.length, 0) / goodRuns.length).toFixed(2)) : null,
      totalInputTokens: requestTokens.reduce((sum, value) => sum + value, 0),
      totalOutputTokens: outputTokens.reduce((sum, value) => sum + value, 0),
      apiErrorCounts: errorCounts,
      actualRoutedModels: [...new Set(modelRuns.flatMap((record) => record.apiRequests.map((request) => request.actualModel).filter(Boolean)))],
      actualProviders: [...new Set(modelRuns.flatMap((record) => record.apiRequests.map((request) => request.actualProvider).filter(Boolean)))],
      requestToolNames: [...new Set(modelRuns.flatMap((record) => record.apiRequests.flatMap((request) => request.toolNames || [])))],
      executedBookQueries: modelRuns.flatMap((record) => record.toolExecutions.map((execution) => execution.query)),
      advertisedToolNames: [...new Set(modelRuns.flatMap((record) => record.apiRequests.flatMap((request) => request.toolNames || [])))],
      modelToolCallRequests: modelRuns.flatMap((record) => record.returnedToolCalls || []),
      actualBookToolExecutions: modelRuns.flatMap((record) => record.toolResultSummary || []),
    }];
  }));
  const summary = {
    attemptedRuns: records.length,
    successfulRuns: successful.length,
    failedRuns: records.length - successful.length,
    overallAveragePlanCitationCoveragePct: successful.length
      ? Number((successful.reduce((sum, record) => sum + record.quality.planCitationCoveragePct, 0) / successful.length).toFixed(1))
      : null,
    perModel,
    allModelsHaveSuccessfulRuns: successfulByModel.every((entry) => entry.count > 0),
    successfulRunsPerModel: successfulByModel,
  };
  const report = {
    auditRunId,
    createdAt: new Date().toISOString(),
    safety: { databaseAiConfigChanged: false, syllabusChanged: false, durableProposalWritesSuppressed: true, cacheDisabled: true },
    configuredModelBeforeAudit: aiConfig.model,
    relayOrigin: new URL(aiConfig.baseUrl).origin,
    syllabus: { id: syllabus.id, status: syllabus.status, updatedAt: syllabus.updatedAt.toISOString(), course: syllabus.courses },
    models,
    repeats,
      summary,
    runSelection: { requestedModels: models, successfulRunsByModel: successfulByModel, allModelsComplete: successfulByModel.every((item) => item.count >= repeats) },
    runConfiguration: { runTimeoutMs, pauseBetweenRunsMs, availableMemoryMbAtReport: Math.round(os.freemem() / 1024 / 1024) },
    auditReport: "backend/scripts/syllabus-ai-generation-audit-report.md",
    crossModelComparisons: models.every((model) => successful.some((record) => record.model === model))
      ? compareSuccessfulModels(successful)
      : [],
    withinModelComparisons: comparisons,
    rawJsonl: path.basename(rawPath),
  };
  const stream = createWriteStream(jsonPath, { flags: "w", mode: 0o600 });
  stream.write(JSON.stringify(report, null, 2));
  stream.end();
  await once(stream, "close");
  return { jsonPath, rawPath, summary };
}

function compareSuccessfulModels(records) {
  const byModel = new Map();
  for (const record of records) {
    const modelRecords = byModel.get(record.model) ?? [];
    modelRecords.push(record);
    byModel.set(record.model, modelRecords);
  }
  const models = [...byModel.entries()];
  const comparisons = [];
  for (let left = 0; left < models.length; left += 1) {
    for (let right = left + 1; right < models.length; right += 1) {
      const [leftModel, leftRuns] = models[left];
      const [rightModel, rightRuns] = models[right];
      comparisons.push({
        models: [leftModel, rightModel],
        meanPlanCitationCoveragePct: [meanOf(leftRuns, (run) => run.quality.planCitationCoveragePct), meanOf(rightRuns, (run) => run.quality.planCitationCoveragePct)],
        meanWithinModelWholeSyllabusConsistency: [meanWithinModelConsistency(leftRuns), meanWithinModelConsistency(rightRuns)],
        meanLearningPlanRows: [meanOf(leftRuns, (run) => run.quality.planRows), meanOf(rightRuns, (run) => run.quality.planRows)],
        meanBlankPlanReferenceCells: [meanOf(leftRuns, (run) => run.quality.blankPlanReferenceCells), meanOf(rightRuns, (run) => run.quality.blankPlanReferenceCells)],
      });
    }
  }
  return comparisons;
}

function meanOf(records, select) {
  return records.length ? Number((records.reduce((sum, record) => sum + select(record), 0) / records.length).toFixed(2)) : null;
}

function meanWithinModelConsistency(runs) {
  const values = runs.flatMap((run) => runs
    .filter((peer) => peer !== run)
    .map((peer) => jaccard(contentTokens(run.generatedContents), contentTokens(peer.generatedContents))));
  return values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(3)) : null;
}

function readSessionFromFile(filePath) {
  return new Promise((resolve, reject) => {
    let pending = "";
    const results = [];
    const input = createReadStream(filePath, { encoding: "utf8" });
    input.on("error", reject);
    input.on("data", (chunk) => {
      pending += chunk;
      let newline;
      while ((newline = pending.indexOf("\n")) >= 0) {
        const line = pending.slice(0, newline);
        pending = pending.slice(newline + 1);
        if (line) results.push(JSON.parse(line));
      }
    });
    input.on("end", () => {
      if (pending) results.push(JSON.parse(pending));
      resolve(results);
    });
  });
}

async function verifyAuditTrace(outputPath) {
  const file = path.resolve(outputPath);
  const trace = await readSessionFromFile(file);
  const users = new Set(trace.filter((row) => row.type === "user").map((row) => row.uuid));
  const entries = trace.filter((row) => ["user", "assistant", "system", "attachment"].includes(row.type));
  const byId = new Map(entries.map((row) => [row.uuid, row]));
  let current = entries.at(-1);
  const visited = new Set();
  while (current?.parentUuid) {
    if (visited.has(current.uuid)) throw new Error(`Trace parent cycle at ${current.uuid}`);
    visited.add(current.uuid);
    const parent = byId.get(current.parentUuid);
    if (!parent) break;
    current = parent;
  }
  return { messages: entries.length, userMessages: users.size, rootType: current?.type ?? null, leafUuid: entries.at(-1)?.uuid ?? null };
}

if (require.main === module) main().catch((error) => {
  console.error(`[audit] FAILED: ${error?.message || error}`);
  if (error?.stack) console.error(error.stack.split("\n").slice(0, 8).join("\n"));
  if (!auditAbortController.signal.aborted) auditAbortController.abort(error);
  if (error?.name === "AbortError" || /memory|resource/i.test(String(error?.message || error))) clearLocalEmbeddingModelCache().catch(() => {});
  const partialPath = path.join(outputDir, `live-syllabus-generation-audit-${auditRunId}.partial.json`);
  fs.promises.writeFile(partialPath, JSON.stringify({ auditRunId, failedAt: new Date().toISOString(), error: String(error?.message || error || "Unknown error").split("\n")[0].slice(0, 500) }, null, 2), { mode: 0o600 }).catch(() => {});
  if (activePrisma) {
    activePrisma.$disconnect().catch(() => {}).finally(() => {
      restoreRunPatches(activeRunState);
      activeRunState = null;
      process.exitCode = 1;
    });
  } else {
    process.exitCode = 1;
  }
});

module.exports = { completionSummary };
