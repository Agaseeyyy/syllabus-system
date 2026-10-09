// LLM mapping for syllabus import: raw extracted text + template structure ->
// { contents, unmapped }. Mapping targets are derived purely from the template
// structure, so new templates work without code changes here.
const { AppError } = require("../../../shared/utils/AppError");
const { getVercelModel } = require("../../../shared/lib/llm-client");
const {
  startsWithOutcomeLabel,
  DOC_LOOP_ROWS_PREFIX,
} = require("../../templates/utils/parse-program-outcomes");

function parseJsonRobust(text) {
  if (!text || typeof text !== "string") return null;
  let raw = text.trim();
  const codeMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (codeMatch) raw = codeMatch[1].trim();
  try {
    return JSON.parse(raw);
  } catch (_) {}
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    const slice = raw.slice(first, last + 1);
    try {
      return JSON.parse(slice);
    } catch (_) {}
  }
  return null;
}

/**
 * Clamp LLM output to the template shape: unknown keys dropped, strings capped
 * at 4000 chars, loop rows capped at 50 and filtered to those with at least one
 * non-empty field. Locked-only loops yield [] since rows would be unreachable.
 * @param {Object|null} parsed raw LLM JSON
 * @param {{variables: Array, loops: Array}} structure
 * @returns {Object} keys = structure variable/loop names only
 */
function sanitizeMapped(parsed, structure) {
  const out = {};
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    for (const v of structure.variables || []) out[v.name] = "";
    for (const l of structure.loops || []) out[l.name] = [];
    return out;
  }
  const varNames = new Set((structure.variables || []).map((v) => v.name));
  const loopMap = new Map((structure.loops || []).map((l) => [l.name, l]));
  for (const vn of varNames) {
    const v = parsed[vn];
    out[vn] = typeof v === "string" ? v.slice(0, 4000) : "";
  }
  for (const [ln, loop] of loopMap) {
    const arr = parsed[ln];
    if (!Array.isArray(arr)) {
      out[ln] = [];
      continue;
    }
    const fieldNames = new Set((loop.fields || []).map((f) => f.name));
    const rows = arr
      .slice(0, 50)
      .map((r) => {
        if (!r || typeof r !== "object" || Array.isArray(r)) return null;
        const row = {};
        for (const fn of fieldNames) {
          const val = r[fn];
          row[fn] =
            typeof val === "string"
              ? val.slice(0, 2000)
              : val != null
                ? String(val).slice(0, 2000)
                : "";
        }
        return row;
      })
      .filter(Boolean)
      .filter((r) => Object.values(r).some((v) => v && String(v).trim() !== ""));
    const editableCount = (loop.fields || []).filter((f) => !f.locked).length;
    if (editableCount === 0) {
      out[ln] = [];
      // Locked loops hold no editable cells, so the document rows above are about
      // to be discarded. Keep them as a sidecar only when a cell looks like a PO
      // line — the Program Outcomes matrix reconciler is the sole consumer.
      const holdsOutcomeLabel = rows.some((r) => Object.values(r).some(startsWithOutcomeLabel));
      if (holdsOutcomeLabel) out[`${DOC_LOOP_ROWS_PREFIX}${ln}`] = rows;
      continue;
    }
    out[ln] = rows.length ? rows : [];
  }
  return out;
}

/**
 * Normalize the LLM-provided `_unmapped` array into [{heading, excerpt}] for the
 * review UI. LLM output is untrusted: every field is coerced and length-capped.
 */
function normalizeUnmapped(rawUnmapped) {
  if (!Array.isArray(rawUnmapped)) return [];
  return rawUnmapped
    .slice(0, 15)
    .map((item) => ({
      heading:
        item && typeof item === "object" && item.heading != null
          ? String(item.heading).slice(0, 500)
          : "",
      excerpt:
        item && typeof item === "object" && item.excerpt != null
          ? String(item.excerpt).slice(0, 2000)
          : "",
    }))
    .filter((item) => item.heading.trim() !== "" || item.excerpt.trim() !== "");
}

/**
 * Map extracted syllabus text onto template variables/loops via a single LLM call.
 * @param {{rawText: string, structure: {variables: Array, loops: Array}}} params
 *   structure comes from the template row; variables/loops define the output shape.
 * @returns {Promise<{contents: Object<string, string|Array>, unmapped: Array<{heading: string, excerpt: string}>}>}
 *   contents keys are exactly the structure's variable/loop names (missing values
 *   default to "" / []); unmapped lists up to 15 skipped document blocks for review.
 * @throws {AppError} 502 when the LLM call fails or returns unparseable JSON
 */
async function mapImportedTextToContents({ rawText, structure }) {
  if (!structure || typeof structure !== "object") return { contents: {}, unmapped: [] };
  const truncated = String(rawText || "").slice(0, 30000);
  const emptyContents = (() => {
    const empty = {};
    for (const v of structure.variables || []) empty[v.name] = "";
    for (const l of structure.loops || []) empty[l.name] = [];
    return empty;
  })();
  if (!truncated.trim()) {
    return { contents: emptyContents, unmapped: [] };
  }

  const variables = (structure.variables || []).map((v) => ({
    name: v.name,
    label: v.label || v.name,
  }));
  const loops = (structure.loops || []).map((l) => ({
    name: l.name,
    label: l.label || l.name,
    fields: (l.fields || []).map((f) => ({ name: f.name, label: f.label || f.name })),
  }));

  const systemPrompt =
    "You are a syllabus import assistant. Map the extracted syllabus text onto the template structure.\n" +
    'Return ONLY valid JSON object: { "<variableName>": "string value", "<loopName>": [ { "<fieldName>": "string" }, ... ], "_unmapped": [ { "heading": "section heading or title", "excerpt": "short excerpt of the content" }, ... ] }.\n' +
    'Keep only names from the structure. For variables, extract relevant section text or leave "" if not found.\n' +
    "For loops, extract rows found in text, map fields; if no rows found leave empty array.\n" +
    'For "_unmapped", list up to 15 document blocks/headings (e.g. replaced tables, extra sections) whose content did NOT fit any variable or loop field above. If everything mapped onto the structure, use an empty array []. Each item needs a short "heading" and a brief "excerpt" of the skipped content.\n' +
    'Do not add extra keys other than those described. Do not include "_unmapped" keys inside loop rows.\n' +
    "Keep values concise but complete (preserve paragraphs). Truncate each string to ~2000 chars.";

  const userPrompt = `Structure:\n${JSON.stringify({ variables, loops }, null, 2)}\n\nExtracted text (truncated to 30000 chars):\n${truncated}\n\nReturn JSON only.`;

  try {
    const { generateText } = require("ai");
    const model = getVercelModel({
      extraBody: {
        thinking: { type: "disabled" },
        reasoning_effort: "low",
      },
    });
    const result = await generateText({
      model,
      temperature: 0.1,
      // A full institutional template maps to ~7k+ output tokens; the old 6000
      // cap truncated the JSON mid-response into an unparseable body.
      maxOutputTokens: 20000,
      system: systemPrompt,
      prompt: userPrompt,
      abortSignal: AbortSignal.timeout(60000),
    });
    if (result.finishReason === "length") {
      throw new AppError(
        "This template is too large to map in one pass. Trim its fields or split the import.",
        502,
      );
    }
    const parsed = parseJsonRobust(result.text || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new AppError(
        "AI mapping returned an unreadable response. Please retry the import.",
        502,
      );
    }
    const unmapped = normalizeUnmapped(parsed._unmapped);
    const cleanParsed = { ...parsed };
    delete cleanParsed._unmapped;
    const contents = sanitizeMapped(cleanParsed, structure);
    return { contents, unmapped };
  } catch (e) {
    if (e instanceof AppError) throw e;
    const reason = e instanceof Error ? e.message : String(e);
    console.warn("[import] LLM mapping failed:", reason);
    throw new AppError(`AI mapping failed: ${reason}. Please retry the import.`, 502);
  }
}

/**
 * Compute import coverage stats for the review UI by diffing mapped contents
 * against the template structure.
 * @returns {{fields: number, matched: number, tables: number, rows: number}}
 */
function computeImportStats(structure, contents) {
  const safeContents = contents && typeof contents === "object" ? contents : {};
  const variables = structure.variables || [];
  const loops = structure.loops || [];
  const fields = variables.length;
  const matched = variables.filter((v) => String(safeContents[v.name] ?? "").trim() !== "").length;
  const tables = loops.length;
  const rows = loops.reduce((sum, l) => {
    const arr = safeContents[l.name];
    return sum + (Array.isArray(arr) ? arr.length : 0);
  }, 0);
  return { fields, matched, tables, rows };
}

function lockedFieldNamesForLoop(structure, loopName) {
  const loop = (structure?.loops ?? []).find((l) => l?.name === loopName);
  if (!loop) return null;
  const names = (loop.fields ?? []).filter((f) => f?.name && f.locked).map((f) => f.name);
  return names.length > 0 ? new Set(names) : null;
}

function applyStoredDefaultsToContents(contents, structure, lockedFields) {
  const next = { ...contents };
  const variableNames = new Set((structure?.variables ?? []).map((variable) => variable?.name));
  const loopNames = new Set((structure?.loops ?? []).map((loop) => loop?.name));

  for (const [key, value] of Object.entries(lockedFields ?? {})) {
    if (variableNames.has(key) && next[key] === "") {
      next[key] = value;
      continue;
    }

    if (loopNames.has(key) && Array.isArray(value)) {
      // Snapshots may carry example values for UNLOCKED columns too (analysis
      // hydrates full template rows for preview/AI format reference). Only
      // locked columns are authoritative for new syllabi; seeding the rest
      // fills instructor-editable fields with the template's own text.
      const lockedNames = lockedFieldNamesForLoop(structure, key);
      if (!lockedNames) {
        next[key] = value;
        continue;
      }
      next[key] = value.map((row) => {
        if (!row || typeof row !== "object") return row;
        const filtered = {};
        for (const name of lockedNames) {
          if (name in row) filtered[name] = row[name];
        }
        return filtered;
      });
    }
  }

  return next;
}

/**
 * Extract the document Program-Outcome rows that sanitizeMapped parked under
 * `__docLoopRows:*` keys. Returns the concatenated rows or null when absent.
 */
function collectDocLoopRows(contents) {
  const rows = [];
  for (const [k, v] of Object.entries(contents || {})) {
    if (k.startsWith(DOC_LOOP_ROWS_PREFIX) && Array.isArray(v)) rows.push(...v);
  }
  return rows.length > 0 ? rows : null;
}

/** Return contents without any `__docLoopRows:*` keys. */
function stripDocLoopRows(contents) {
  const clean = {};
  for (const [k, v] of Object.entries(contents || {})) {
    if (k.startsWith(DOC_LOOP_ROWS_PREFIX)) continue;
    clean[k] = v;
  }
  return clean;
}

module.exports = {
  mapImportedTextToContents,
  computeImportStats,
  applyStoredDefaultsToContents,
  sanitizeMapped,
  collectDocLoopRows,
  stripDocLoopRows,
};
