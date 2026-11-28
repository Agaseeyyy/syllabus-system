"use strict";

// LLM output → validated suggestion object: JSON extraction, string
// coercion, zod validation, locked-key stripping, and the graceful
// truncate/pad fallback for pinned row-count mismatches.

const { z } = require("zod");
const {
  coerceAiStringsFromStructure,
  isLoopFullyLocked,
  getLoopArrayBounds,
} = require("../../templates");
const { AppError } = require("../../../shared/utils/AppError");

// Structured diagnostic for any parse/validation failure — always explains WHY
// on the console without dumping large payloads (head capped at 120 chars,
// total line < 200).
function logBadPayload(rawText, status = "unknown") {
  const raw = typeof rawText === "string" ? rawText : "";
  const head = raw
    .slice(0, 120)
    .replace(/\\/g, "\\\\")
    .replace(/[\r\n\t"]/g, (c) => ({ "\r": "\\r", "\n": "\\n", "\t": "\\t", '"': '\\"' })[c]);
  console.warn(`[ai/parse-validate] LLM bad payload: len=${raw.length} status=${status} head=${head}`);
}

// Strip keys snapshotted in template.lockedFields from a validated object —
// the server-side lock guarantee on top of schema-level exclusion.
// Partially locked loops keep their generated unlocked fields, so only fully
// locked loop names and non-loop (scalar) keys are stripped here.
function stripLockedKeys(validated, structure, lockedFields) {
  const lockedKeys = new Set(Object.keys(lockedFields ?? {}));
  for (const loop of structure?.loops ?? []) {
    if (!isLoopFullyLocked(loop, lockedKeys)) lockedKeys.delete(loop.name);
  }
  for (const key of lockedKeys) {
    delete validated[key];
  }
  return validated;
}

// Normalise invalid grading-period names: the only valid periods are
// Midterm and Finals, but flash-class models obey direct user instructions
// ("use Prelim 25%…") over general prompt rules (measured twice) and then
// PROPAGATE the invalid scheme across sections ("Prelim Quiz 1" in
// assessment, "(Prelim/Midterm/Finals)" in the outline). Deterministic
// post-parse across ALL generated string fields; \bprelim\b never matches
// legitimate "preliminary". Renames to the valid period it precedes.
const INVALID_GRADING_PERIOD_PATTERN = /\bprelim\b/gi;
function normalizeInvalidGradingPeriods(validated) {
  const walk = (value) => {
    if (typeof value === "string") {
      const replaced = value.replace(INVALID_GRADING_PERIOD_PATTERN, "Midterm");
      // "(Prelim/Midterm/Finals)" normalizes to a doubled period —
      // collapse the duplicate inside slash lists so student-facing text
      // stays clean.
      return replaced.replace(/\bMidterm(\s*\/\s*Midterm)+/gi, "Midterm");
    }
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === "object") {
      for (const key of Object.keys(value)) value[key] = walk(value[key]);
      return value;
    }
    return value;
  };
  if (validated && typeof validated === "object") walk(validated);
  return validated;
}

function extractJsonText(rawText, { allowTopLevelArray = false } = {}) {
  let cleanText = (rawText || "").trim();
  cleanText = cleanText.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();

  if ((cleanText.startsWith("\"{\"") || cleanText.startsWith("\"{[")) && cleanText.endsWith("}\"")) {
    try {
      cleanText = JSON.parse(cleanText);
    } catch (_) {}
  }

  // A bare top-level array is not a document: the generic parse boundary keeps
  // slicing at the first `{`, so a malformed document such as
  // `["plan", {...}]` still fails instead of being coerced into a template.
  // Array-shaped contracts (the blank-cell repair fallback) opt in explicitly.
  if (allowTopLevelArray && cleanText.startsWith("[")) {
    const lastBracket = cleanText.lastIndexOf("]");
    return lastBracket === -1 ? cleanText : cleanText.substring(0, lastBracket + 1);
  }

  const firstBrace = cleanText.indexOf("{");
  const lastBrace = cleanText.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1) {
    cleanText = cleanText.substring(firstBrace, lastBrace + 1);
  }
  return cleanText;
}

// §143 — kill switch for the envelope repair below. Default ON (the fixed
// behaviour); `AI_SECTION_JSON_REPAIR=false` restores the strict pre-fix path.
function sectionJsonRepairEnabled(envValue = process.env.AI_SECTION_JSON_REPAIR) {
  return String(envValue ?? "true").toLowerCase() !== "false";
}

const MAX_ENVELOPE_REPAIR_CHARS = 500000;

/**
 * Repair ONLY the JSON envelope — never content, keys or row counts. A long
 * section generation can emit an unescaped `"` inside an HTML attribute or a
 * quoted phrase: the first closing quote terminates the JSON string early and
 * JSON.parse reports "Expected ',' or '}' after property value". Escape those
 * interior quotes in place and re-parse. Every repaired payload still goes
 * through the SAME zod validation, so a malformed shape or a failed schema
 * check fails exactly as before.
 * @returns {{value: object, changes: number}|null} null when no safe repair applied
 */
function repairJsonEnvelope(cleanText) {
  if (!cleanText || cleanText.length > MAX_ENVELOPE_REPAIR_CHARS) return null;
  const stack = [];
  let expectingKey = false;
  let inString = false;
  let keyString = false;
  let escaped = false;
  let changes = 0;
  let repaired = "";
  const nextNonSpace = (text, from) => {
    for (let i = from; i < text.length; i += 1) if (!/\s/.test(text[i])) return text[i];
    return "";
  };
  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    if (inString) {
      if (escaped) { repaired += ch; escaped = false; continue; }
      if (ch === "\\") { repaired += ch; escaped = true; continue; }
      if (ch === '"') {
        const after = nextNonSpace(cleanText, i + 1);
        const terminator = keyString && stack[stack.length - 1] === "object"
          ? after === ":"
          : after === "" || after === "," || after === "}" || after === "]";
        if (!terminator) { repaired += '\\"'; changes += 1; continue; }
        repaired += ch;
        inString = false;
        if (keyString) { keyString = false; expectingKey = false; }
        continue;
      }
      repaired += ch;
      continue;
    }
    if (/\s/.test(ch)) { repaired += ch; continue; }
    if (ch === '"') {
      inString = true;
      keyString = stack[stack.length - 1] === "object" && expectingKey;
      repaired += ch;
      continue;
    }
    if (ch === "{") { stack.push("object"); expectingKey = true; repaired += ch; continue; }
    if (ch === "[") { stack.push("array"); expectingKey = false; repaired += ch; continue; }
    if (ch === "}") { stack.pop(); expectingKey = false; repaired += ch; continue; }
    if (ch === "]") { stack.pop(); expectingKey = false; repaired += ch; continue; }
    if (ch === ":") { expectingKey = false; repaired += ch; continue; }
    if (ch === ",") { expectingKey = stack[stack.length - 1] === "object"; repaired += ch; continue; }
    repaired += ch;
  }
  if (!changes) return null;
  try {
    return { value: JSON.parse(repaired), changes };
  } catch (_) {
    return null;
  }
}

// The LLM sometimes emits raw control characters inside JSON strings; escape
// the legal ones and drop the rest, then retry the parse.
function parseJsonLeniently(cleanText, rawText) {
  let parseError;
  try {
    return JSON.parse(cleanText);
  } catch (_) {}
  // eslint-disable-next-line no-control-regex -- intentional: strip raw control characters the LLM emits
  const sanitized = cleanText.replace(/[\u0000-\u001F]+/g, (match) => {
    if (match === "\n") return "\\n";
    if (match === "\r") return "\\r";
    if (match === "\t") return "\\t";
    return "";
  });
  try {
    return JSON.parse(sanitized);
  } catch (error) {
    parseError = error;
  }
  if (sectionJsonRepairEnabled()) {
    // Repair on the control-char-sanitized text so both boundary fixes can
    // compose instead of one masking the other.
    const repaired = repairJsonEnvelope(sanitized);
    if (repaired) {
      console.warn(`[ai/parse-validate] repaired JSON envelope: ${repaired.changes} unescaped quote(s); original error: ${String(parseError?.message ?? "").slice(0, 160)}`);
      return repaired.value;
    }
  }
  logBadPayload(rawText, "AI_INVALID_JSON");
  console.warn(`[ai/parse-validate] JSON parse error: ${String(parseError?.message ?? "").slice(0, 240)}`);
  const err = new AppError("AI returned invalid JSON", 502);
  err.status = "AI_INVALID_JSON";
  err.parseError = String(parseError?.message ?? "").slice(0, 240);
  throw err;
}

// Graceful fallback for pinned row-count mismatches: truncate arrays above
// maxItems, pad below minItems (cloning the last row or an empty row
// template). Returns the fixed object or null when nothing applied or a
// non-size issue is present.
function fixLoopArraySizes(coerced, zodError, structure, schemaOptions) {
  if (
    schemaOptions?.disableArraySizeRepair ||
    schemaOptions?.isDelta ||
    schemaOptions?.strictNoPadding ||
    schemaOptions?.isUpdate
  ) {
    return null;
  }
  let fixedAny = false;
  let hasNonSizeIssue = false;
  for (const issue of zodError.issues) {
    const path = Array.isArray(issue.path) ? issue.path : [];
    // Only top-level loop array size issues are gracefully handled
    if (path.length !== 1 || typeof path[0] !== "string") {
      hasNonSizeIssue = true;
      continue;
    }
    const loopName = String(path[0]);
    const loop = (structure?.loops ?? []).find((l) => l?.name === loopName);
    if (!loop) {
      hasNonSizeIssue = true;
      continue;
    }
    const value = coerced[loopName];
    if (!Array.isArray(value)) {
      hasNonSizeIssue = true;
      continue;
    }
    const isArraySizeCode = issue.code === "too_big" || issue.code === "too_small";
    const isArraySizeMsg = /expected array|too big|too small|array must contain/i.test(String(issue.message ?? ""));
    if (!isArraySizeCode && !isArraySizeMsg) {
      hasNonSizeIssue = true;
      continue;
    }
    const { minItems, maxItems } = getLoopArrayBounds(loop, schemaOptions);
    const rowCount = value.length;
    if (rowCount >= minItems && rowCount <= maxItems) continue; // already within bounds (should not happen)
    if (rowCount > maxItems) {
      if (schemaOptions?.disallowTruncation) {
        hasNonSizeIssue = true;
        continue;
      }
      coerced[loopName] = value.slice(0, maxItems);
      console.warn(`[ai/parse-validate] truncated ${loopName} from ${rowCount} to ${maxItems}`);
      fixedAny = true;
    } else if (rowCount < minItems) {
      if (schemaOptions?.disallowPadding) {
        hasNonSizeIssue = true;
        continue;
      }
      const neededRows = minItems - rowCount;
      // Clone last row template for padding; if empty, build an empty row from loop fields
      const lastRow = rowCount > 0 ? value[rowCount - 1] : null;
      let templateRow;
      if (lastRow && typeof lastRow === "object" && !Array.isArray(lastRow)) {
        templateRow = { ...lastRow };
      } else {
        const fieldNames = (loop.fields ?? []).map((f) => (typeof f === "string" ? f : f?.name)).filter(Boolean);
        templateRow = Object.fromEntries(fieldNames.map((fieldName) => [fieldName, ""]));
        // Ensure string coercion for any missing fields
        const coercedFields = coerceAiStringsFromStructure({ [loopName]: [templateRow] }, structure, schemaOptions)[loopName];
        if (Array.isArray(coercedFields) && coercedFields[0]) templateRow = coercedFields[0];
      }
      const padded = [...value];
      for (let i = 0; i < neededRows; i += 1) padded.push({ ...templateRow });
      coerced[loopName] = padded;
      console.warn(`[ai/parse-validate] padded ${loopName} from ${rowCount} to ${minItems}`);
      fixedAny = true;
    }
  }
  if (hasNonSizeIssue || !fixedAny) return null;
  return coerced;
}

/**
 * Template coercion rebuilds the payload from template fields only, so a stage
 * that declares an extra INTERNAL key on its own schema (the block draft's
 * catalog annotations) would lose it before Zod ever sees it. Carry exactly the
 * keys the schema declares that are not template sections — an arbitrary field
 * in the model's output still has no declaration to survive on, and locked
 * template fields stay template-owned, so both keep failing as before.
 * @param {object} parsed - parsed model payload
 * @param {object} zodSchema - schema built for this call's scope
 * @param {object} structure - template structure
 * @param {object} schemaOptions - schema build options
 * @returns {object} payload for zod validation
 */
function coerceStagePayload(parsed, zodSchema, structure, schemaOptions) {
  if (schemaOptions?.noCoercion === true) return parsed;
  const coerced = coerceAiStringsFromStructure(parsed, structure, schemaOptions);
  const templateKeys = new Set([...(structure?.variables ?? []), ...(structure?.loops ?? [])].map(entry => entry.name));
  for (const key of Object.keys(zodSchema?.shape ?? {})) {
    if (templateKeys.has(key) || parsed?.[key] === undefined) continue;
    coerced[key] = parsed[key];
  }
  return coerced;
}

/**
 * Extract JSON from raw LLM text, coerce string fields, and validate against
 * the zod schema. The LLM sometimes wraps JSON in markdown or adds extra
 * text — strip everything outside the first { … } before parsing.
 * @param {string} rawText - raw LLM output
 * @param {object} zodSchema - schema built for this call's scope
 * @param {object} structure - template structure
 * @param {object} schemaOptions - schema build options (lockedFields, expectedLoopRowCounts, …)
 * @returns {object} validated suggestion object
 * @throws {AppError} 502 with the zod issues when validation fails
 */
function parseAndValidate(rawText, zodSchema, structure, schemaOptions) {
  const parsed = parseJsonLeniently(
    extractJsonText(rawText, { allowTopLevelArray: schemaOptions?.allowTopLevelArray === true }),
    rawText,
  );
  // Delta runs are parsed strictly. coerceAiStringsFromStructure rebuilds the
  // object from known template sections, which would drop a `{ newRows }`
  // payload entirely and silently blank missing cells — the opposite of the
  // update contract, where an absent field must fail the schema.
  const strict = schemaOptions?.noCoercion === true;

  try {
    const coerced = coerceStagePayload(parsed, zodSchema, structure, schemaOptions);
    const validated = zodSchema.parse(coerced);
    const unlocked = stripLockedKeys(validated, structure, schemaOptions.lockedFields);
    // Evidence-assessment callers must inspect the original quote/reason text.
    return schemaOptions.skipContentNormalization ? unlocked : normalizeInvalidGradingPeriods(unlocked);
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error;

    // The size repair (truncate/pad) is a fresh-fill convenience. A delta run
    // must never be padded or truncated toward a count, so it is skipped.
    if (!strict) {
      try {
        const coercedForFix = coerceStagePayload(parsed, zodSchema, structure, schemaOptions);
        const fixed = fixLoopArraySizes(coercedForFix, error, structure, schemaOptions);
        if (fixed) {
          const revalidated = zodSchema.parse(fixed);
          const unlocked = stripLockedKeys(revalidated, structure, schemaOptions.lockedFields);
          return schemaOptions.skipContentNormalization ? unlocked : normalizeInvalidGradingPeriods(unlocked);
        }
      } catch (fixError) {
        // If the fix attempt itself fails validation, report that failure —
        // otherwise fall through to the original error below.
        if (fixError instanceof z.ZodError) throw validationFailure(rawText, fixError);
      }
    }
    throw validationFailure(rawText, error);
  }
}

function validationFailure(rawText, zodError) {
  logBadPayload(rawText);
  const error = new AppError(
    `AI output failed validation: ${zodError.issues
      .map((issue) =>
        [issue.path.length ? issue.path.join(".") : null, issue.message]
          .filter(Boolean)
          .join(" — "),
      )
      .join("; ")}`,
    502,
  );
  // A schema miss is content, not transport. Re-sending the identical prompt
  // cannot fix it, so the transport retry wrapper must not burn its budget on
  // it — the callers that can add rejection feedback own the retry.
  error.status = "AI_INVALID_OUTPUT";
  return error;
}

module.exports = {
  parseAndValidate,
  sectionJsonRepairEnabled,
};
