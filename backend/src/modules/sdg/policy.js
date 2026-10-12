const { randomUUID, createHash } = require("node:crypto");
const { parseFragment, serialize } = require("parse5");
const { z } = require("zod");
const { AppError } = require("../../shared/utils/AppError");
const { COURSE_SDG_SELECTION, COURSE_SDG_IDS, TOPIC_ROW_ID, TOPIC_SDG_IDS, SDG_FOCUS_ATTRIBUTE, getTopicContentField, removeTopicSdgAnnotation, formatSdgLabel, renderTopicSdgAnnotation } = require("@syllabus-system/shared");
const { SDG_CATALOG } = require("./catalog");

const validIds = new Set(SDG_CATALOG.options.map(option => option.id));
const idsSchema = z.array(z.string()).max(17);

function parseSdgIds(value) {
  let parsed;
  try { parsed = idsSchema.parse(typeof value === "string" ? JSON.parse(value) : value ?? []); }
  catch { throw new AppError("SDG selections must contain official catalog IDs.", 422); }
  if (parsed.some(id => !validIds.has(id))) throw new AppError("Select SDGs from the official catalog.", 422);
  return [...new Set(parsed)];
}

function getCourseSdgIds(structure, choices = {}, contents = {}) {
  choices ??= {};
  if (Object.hasOwn(choices, COURSE_SDG_SELECTION)) return parseSdgIds(choices[COURSE_SDG_SELECTION]);
  const fields = (structure.variables ?? []).filter(field => field.binding === "sdg_focus");
  const hasChoices = fields.some(field => Object.hasOwn(choices, field.name));
  return parseSdgIds(fields.flatMap(field => hasChoices ? choices[field.name] ?? [] : mentionedSdgIds(contents[field.name])));
}

function textOf(node) {
  return node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(textOf).join(" ");
}

// Recognize official catalog codes, independent of template labels or keys.
// Structured IDs remain authoritative; this also catches pasted legacy annotations.
function mentionedSdgIds(value) {
  const text = textOf(parseFragment(String(value ?? "")));
  const tokens = [...new Intl.Segmenter("en", { granularity: "word" }).segment(text)]
    .filter(segment => segment.isWordLike).map(segment => segment.segment.toUpperCase());
  const ids = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const prefix = token.startsWith("SDGS") ? "SDGS" : "SDG";
    const suffix = token.startsWith(prefix) ? token.slice(prefix.length) : null;
    const numbers = suffix ? [Number(suffix)] : [];
    if (token === "SDG" || token === "SDGS") {
      for (let next = index + 1; Number.isInteger(Number(tokens[next])); next++) numbers.push(Number(tokens[next]));
    }
    for (const number of numbers.filter(Number.isInteger)) {
      const id = `SDG${number}`;
      if (!validIds.has(id)) throw new AppError(`Unknown SDG code ${number}. Select an official SDG.`, 422);
      ids.push(id);
    }
  }
  for (const option of SDG_CATALOG.options) {
    if (text.includes(option.label) || text.includes(formatSdgLabel(option.id, option.label))) ids.push(option.id);
  }
  return [...new Set(ids)];
}

function removeSdgAnnotation(value) {
  value = String(value ?? "");
  const withoutGenerated = removeTopicSdgAnnotation(value);
  if (withoutGenerated !== value || !value.includes(SDG_FOCUS_ATTRIBUTE)) return withoutGenerated;
  const fragment = parseFragment(String(value ?? ""));
  const visit = node => {
    node.childNodes = (node.childNodes ?? []).filter(child =>
      !child.attrs?.some(attr => attr.name === SDG_FOCUS_ATTRIBUTE));
    for (const child of node.childNodes) visit(child);
  };
  visit(fragment);
  return serialize(fragment);
}

function resolveTopicSdgs(contents, structure, courseIds, namespace, { strict = true } = {}) {
  courseIds = parseSdgIds(courseIds);
  const allowed = new Set(courseIds);
  const next = { ...contents };
  if (courseIds.length || structure.variables?.some(field => field.binding === "sdg_focus") ||
    structure.loops?.some(loop => getTopicContentField(loop))) next[COURSE_SDG_IDS] = JSON.stringify(courseIds);
  const topics = {};
  const seen = new Set();
  const issues = [];
  const reject = message => {
    if (strict) throw new AppError(message, 422);
    issues.push(message);
  };
  for (const loop of structure.loops ?? []) {
    const field = getTopicContentField(loop);
    if (!field || !Array.isArray(contents[loop.name])) continue;
    const occurrences = new Map();
    next[loop.name] = contents[loop.name].map(row => {
      const fingerprint = JSON.stringify(Object.entries(row).filter(([key]) => !key.startsWith("_")).sort());
      const occurrence = occurrences.get(fingerprint) ?? 0;
      occurrences.set(fingerprint, occurrence + 1);
      // Existing legacy rows receive repeatable initial identities on reads;
      // the first save persists them. New drafts use random persisted UUIDs.
      const seed = namespace ? createHash("sha256").update(JSON.stringify([namespace, loop.semantic.id, fingerprint, occurrence])).digest("hex") : null;
      const initialId = seed ? `${seed.slice(0, 8)}-${seed.slice(8, 12)}-4${seed.slice(13, 16)}-a${seed.slice(17, 20)}-${seed.slice(20, 32)}` : randomUUID();
      const id = row[TOPIC_ROW_ID] ?? initialId;
      if (!z.uuid().safeParse(id).success || seen.has(id)) {
        throw new AppError("Topic rows need unique stable IDs. Refresh the draft before saving.", 422);
      }
      seen.add(id);
      const body = removeSdgAnnotation(row[field.name]);
      const mentioned = mentionedSdgIds(body);
      // Pasted text and AI revisions can add a catalog reference without using
      // the picker. Normalize both representations through the same scope guard.
      const selected = [...new Set([...parseSdgIds(row[TOPIC_SDG_IDS]), ...mentioned])];
      if ([...selected, ...mentioned].some(sdg => !allowed.has(sdg))) {
        reject(`Topic SDGs in ${loop.label ?? loop.name} must belong to the course SDG selection. Update Selections or remove the out-of-scope reference.`);
      }
      const labels = selected.map(sdg => formatSdgLabel(sdg, SDG_CATALOG.options.find(option => option.id === sdg).label));
      const original = String(row[field.name] ?? "");
      const oldLabels = selected.map(sdg => SDG_CATALOG.options.find(option => option.id === sdg).label);
      const oldAnnotation = `<p ${SDG_FOCUS_ATTRIBUTE}="true"><strong>SDG Focus:</strong> ${oldLabels.join("; ")}</p>`;
      const annotation = labels.length && mentioned.length === 0 ? renderTopicSdgAnnotation(labels) : "";
      // Upgrade our old generated format, but preserve an instructor's edited
      // annotation. Scope validation still covers the complete authored text.
      const customized = labels.length > 0 && original !== body && original !== body + oldAnnotation && original !== body + renderTopicSdgAnnotation(labels);
      if (customized && mentionedSdgIds(original).some(sdg => !allowed.has(sdg))) {
        reject("Topic SDGs must belong to the course SDG selection. Remove the out-of-scope reference.");
      }
      topics[id] = { loopId: loop.semantic.id, fieldId: field.semantic.id, ids: selected, labels };
      return { ...row, [TOPIC_ROW_ID]: id, [TOPIC_SDG_IDS]: JSON.stringify(selected), [field.name]: customized ? original : body + annotation };
    });
  }
  return { contents: next, topics, issues: [...new Set(issues)] };
}

function validateSdgContents(contents, structure) {
  const scopeFields = (structure.variables ?? []).filter(field => field.binding === "sdg_focus");
  const headerIds = parseSdgIds(scopeFields.flatMap(field => mentionedSdgIds(contents[field.name])));
  const courseIds = Object.hasOwn(contents, COURSE_SDG_IDS)
    ? parseSdgIds(contents[COURSE_SDG_IDS])
    : headerIds;
  if (scopeFields.length && (headerIds.length !== courseIds.length || headerIds.some(id => !courseIds.includes(id)))) {
    throw new AppError("The course SDG header must match its selected catalog IDs. Save Selections before exporting.", 422);
  }
  return resolveTopicSdgs(contents, structure, courseIds).contents;
}

module.exports = { getCourseSdgIds, parseSdgIds, resolveTopicSdgs, validateSdgContents, removeSdgAnnotation };
