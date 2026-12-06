"use strict";

// Typed entity resolution for the request-guard lane. The classifier says WHAT
// the instructor named (program outcome, course metadata, course indicator);
// this module only compares that kind against template metadata and row counts.
// No instruction prose is ever matched, so English, Tagalog and abbreviations
// resolve through the same rules.

const { isAiEditableTemplateField } = require("@syllabus-system/shared");
const { fixedEntries, pinnedLoopFieldNames } = require("./template-lock");
const { COURSE_INFO_BINDINGS } = require("../../../shared/utils/ai-editability");

// The canonical course-info vocabulary, owned by shared/utils/ai-editability.
// This resolver keeps the historical export name (a Set, for callers that have
// always imported COURSE_METADATA_BINDINGS) but holds no copy of the list.
const COURSE_METADATA_BINDINGS = new Set(COURSE_INFO_BINDINGS);

const PROGRAM_ROLE_KINDS = new Map([
  ["program_outcomes", "program_outcome"],
  ["program_outcome", "program_outcome"],
  ["program_indicators", "program_indicator"],
  ["program_indicator", "program_indicator"],
]);

const COURSE_FIELD_KINDS = new Map([
  ["course_outcomes", "course_outcome"],
  ["course_outcome", "course_outcome"],
  ["outcome_indicator", "course_indicator"],
  ["outcome_indicators", "course_indicator"],
  ["course_indicator", "course_indicator"],
]);

const METADATA_FIELD_BY_BINDING = new Map([
  ["course_description", "description"],
  ["course_title", "title"],
  ["course_title_2", "title"],
  ["course_code", "code"],
]);

function declaredRole(entry) {
  return entry?.semantic?.role ?? entry?.binding ?? null;
}

function entryLabel(entry) {
  return entry?.label ?? entry?.title ?? entry?.name ?? "";
}

function normalizeText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

// A program field can live inside a loop that is not itself program-sourced
// (rev4's constructive alignment matrix). The field's role, binding or source
// is the authority, never the parent loop.
function programFieldKind(field) {
  const roleKind = PROGRAM_ROLE_KINDS.get(declaredRole(field));
  if (roleKind) return roleKind;
  const bindingKind = PROGRAM_ROLE_KINDS.get(field?.binding ?? "");
  if (bindingKind) return bindingKind;
  return field?.valueSource === "program" ? "program_outcome" : null;
}

// A loop is program-managed when it declares a program role/binding or is a
// program-sourced table. A program-sourced scalar is a sign-off/fixed field,
// not a program outcome, so it must not be named as one.
function loopProgramKind(entry) {
  const roleKind = PROGRAM_ROLE_KINDS.get(declaredRole(entry));
  if (roleKind) return roleKind;
  return entry?.valueSource === "program" && Array.isArray(entry.fields) ? "program_outcome" : null;
}

// A course outcome/indicator column is identified by its declared role first,
// then by its binding, and only for a generic/unmapped role by its canonical
// column name (rev4's course_indicator carries role "generic" and no binding).
function courseFieldKind(field) {
  const role = field?.semantic?.role ?? null;
  const fromRole = COURSE_FIELD_KINDS.get(role);
  if (fromRole) return fromRole;
  const fromBinding = COURSE_FIELD_KINDS.get(field?.binding ?? "");
  if (fromBinding) return fromBinding;
  if (role == null || role === "generic") return COURSE_FIELD_KINDS.get(field?.name ?? "") ?? null;
  return null;
}

function metadataKindOf(entry) {
  const role = declaredRole(entry);
  const binding = entry?.binding ?? null;
  const valueSourceMatch = entry?.valueSource === "course";
  const bindingMatch = COURSE_METADATA_BINDINGS.has(role) || COURSE_METADATA_BINDINGS.has(binding) ||
    METADATA_FIELD_BY_BINDING.has(role) || METADATA_FIELD_BY_BINDING.has(binding);
  if (!valueSourceMatch && !bindingMatch) return null;
  // A binding names the owning record, but the template's own flags decide
  // whether this field is writable. An unlocked, AI-enabled user field is
  // editable content, not course metadata (synthetic sdg_focus case).
  if (!valueSourceMatch && isAiEditableTemplateField(entry)) return null;
  return {
    kind: "course_metadata",
    // The declared semantic role may be a generic label while the binding still
    // names the metadata field, so check both.
    metadataField: METADATA_FIELD_BY_BINDING.get(binding) ?? METADATA_FIELD_BY_BINDING.get(role) ?? "other",
  };
}

function normalizeFixedText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(?:a|an|and|for|in|of|on|the|to|with|adjust|change|complete|edit|fix|improve|modify|refine|revise|update)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// One deterministic comparison against the DB labels, never against the
// instruction's intent. The classifier still owns semantics; this only
// prevents a phrase it returned from being mapped onto an unrelated editable
// section when the same phrase names a fixed entry.
function fixedEntryScore(entry, phrase) {
  const text = normalizeFixedText(phrase);
  if (!text) return 0;
  const label = normalizeFixedText(entry.label);
  const key = normalizeFixedText(entry.key);
  const section = normalizeFixedText(entry.sectionLabel);
  const field = normalizeFixedText(entry.field);
  if (label && text === label) return 6;
  if (key && text === key) return 6;
  if (section && field && text.includes(section) && text.includes(field)) return 6;
  if (label.length >= 3 && text.includes(label)) return 5;
  if (key.length >= 3 && text.includes(key)) return 5;
  // "program chair" names the variable `program_chair_name` even when the
  // document's own label is the generic "Reviewed:".
  if (text.includes(" ") && label.length >= 3 && label.includes(text)) return 5;
  if (text.includes(" ") && key.length >= 3 && key.includes(text)) return 5;
  if (field.length >= 3 && text.includes(field)) return 4;
  if (entry.kind === "table") {
    for (const candidate of entry.fields ?? []) {
      const names = [candidate.label];
      // A generic single-word column name ("outcome", "indicator") is not a
      // safe alias: it would match every course-outcome phrase. Only a
      // multi-word key such as `project_tasks` adds information beyond the label.
      const keyName = normalizeFixedText(candidate.name);
      if (keyName.includes(" ")) names.push(candidate.name);
      for (const name of names.map(normalizeFixedText)) {
        if (name.length >= 3 && text.includes(name)) return 3;
      }
    }
  }
  return 0;
}

function fixedEntryForExplicitKey(entry, keys) {
  if (keys.size === 0) return false;
  const candidates = [
    // A partial loop's key names the whole table, not its pinned column. Only
    // a whole table or a scalar may claim the bare key.
    entry.kind === "table" || !entry.section ? entry.key : null,
    entry.field,
    entry.field ? `${entry.key}.${entry.field}` : null,
  ].filter(Boolean);
  return candidates.some(candidate => keys.has(candidate));
}

// Resolve a fixed scalar/table/column the same way typed program and course
// entities are resolved: from the classifier's declared names, then against
// the template's DB-owned labels. A fixed entry outranks the ordinary target
// path, so "grading computation" cannot become the editable assessment rubric.
function resolveFixedEntity({ raw, structure, lockedFields = {} }) {
  const entries = fixedEntries(structure, lockedFields);
  if (entries.length === 0) return null;
  const explicitKeys = new Set([
    ...(raw?.fixedTargets ?? []),
    ...(raw?.targets ?? []).flatMap(target => target.keys ?? []),
  ]);
  const phrases = [
    ...(raw?.namedEntities ?? []).map(entity => entity.phrase),
    ...(raw?.targets ?? []).map(target => target.phrase),
    ...(raw?.unresolvedTargets ?? []),
    ...(raw?.fixedTargets ?? []),
  ].filter(Boolean);

  let best = null;
  for (const entry of entries) {
    let score = fixedEntryForExplicitKey(entry, explicitKeys) ? 7 : 0;
    let matchedPhrase = score > 0 ? phrases[0] ?? null : null;
    for (const phrase of phrases) {
      const phraseScore = fixedEntryScore(entry, phrase);
      if (phraseScore > score) {
        score = phraseScore;
        matchedPhrase = phrase;
      }
    }
    if (score === 0) continue;
    if (!best || score > best.score) best = { entry, score, phrase: matchedPhrase ?? entry.label };
  }
  if (!best) return null;

  const metadata = metadataKindOf(best.entry.entry);
  const phrase = best.phrase ?? best.entry.label;
  if (metadata) {
    return {
      verdict: "read_only",
      entity: { phrase, kind: "course_metadata" },
      metadataField: metadata.metadataField,
      label: best.entry.label,
    };
  }
  return {
    verdict: "fixed",
    entity: { phrase, kind: "locked_field" },
    section: best.entry.section ?? best.entry.key,
    label: best.entry.label,
    field: best.entry.field ?? null,
    entry: best.entry.entry,
  };
}

/**
 * The entities the classifier must be able to name but that are not writable:
 * program-managed content, course metadata, and the editable course-outcome
 * collections that ARE writable. Built from the template only; no model call.
 *
 * @param {object} structure
 * @param {{lockedFields?: object}} [options]
 * @returns {{program: Array, readOnlyMetadata: Array, courseCollections: Array}}
 */
function buildManagedManifest(structure, { lockedFields = {} } = {}) {
  const entries = [...(structure?.variables ?? []), ...(structure?.loops ?? [])];
  const lockedNames = new Set(Object.keys(lockedFields ?? {}));
  const program = [];
  const readOnlyMetadata = [];
  const courseCollections = [];
  const seen = new Set();
  const pushProgram = (key, label, kind) => {
    const identity = `${kind}:${key}`;
    if (!key || seen.has(identity)) return;
    seen.add(identity);
    program.push({ key, label: label || key, kind });
  };

  for (const entry of entries) {
    const fields = Array.isArray(entry.fields) ? entry.fields : [];
    const isLoop = Array.isArray(entry.fields);
    const pinned = lockedNames.has(entry.name);
    const metadata = metadataKindOf(entry);
    const fieldPrograms = fields
      .map(field => ({ field, kind: programFieldKind(field) }))
      .filter(item => item.kind);
    const loopKind = loopProgramKind(entry);
    // A pinned role-less loop is a managed table whose flags were lost on
    // re-analysis; the lock is the only surviving signal. Only a loop that is
    // canonically a program table may be recovered this way: a locked
    // references/requirements table is locked content, not a program outcome.
    // Keep the table's own kind so an indicators table is not typed as outcomes.
    const pinnedProgramKind = pinned && isLoop && !loopKind && !metadata &&
      PROGRAM_ROLE_KINDS.has(entry.name)
      ? PROGRAM_ROLE_KINDS.get(entry.name)
      : null;
    const programEntry = Boolean(loopKind) || Boolean(pinnedProgramKind) || fieldPrograms.length > 0;

    if (programEntry) {
      if (fieldPrograms.length > 0) {
        for (const { field, kind } of fieldPrograms) {
          pushProgram(`${entry.name}.${field.name}`, entryLabel(field), kind);
        }
      } else {
        pushProgram(entry.name, entryLabel(entry), loopKind ?? pinnedProgramKind ?? "program_outcome");
      }
      // A loop that is itself program-managed is fully consumed here. A loop
      // that merely CARRIES program fields may also carry editable course
      // columns, so it keeps flowing through the collection scan below. A pinned
      // role-less loop with no program fields is fully managed; one with fields
      // already listed them and may still carry course columns.
      if (loopKind || (pinnedProgramKind && fieldPrograms.length === 0)) continue;
    }

    if (metadata) {
      readOnlyMetadata.push({
        key: entry.name,
        label: entryLabel(entry) || entry.name,
        kind: metadata.kind,
        metadataField: metadata.metadataField,
      });
      continue;
    }

    const pinnedFields = pinnedLoopFieldNames(entry, lockedFields);
    const courseFields = fields
      // A column fixed in every saved row snapshot is authoritative even when
      // the field's own locked flag was lost on re-analysis.
      .filter(field => isAiEditableTemplateField(field, entry) && !pinnedFields.has(field.name))
      .map(field => ({ field, kind: courseFieldKind(field) }))
      .filter(item => item.kind)
      .map(({ field, kind }) => ({ key: field.name, label: entryLabel(field) || field.name, kind }));
    if (courseFields.length > 0) {
      courseCollections.push({ key: entry.name, label: entryLabel(entry) || entry.name, fields: courseFields });
    }
  }

  return { program, readOnlyMetadata, courseCollections };
}

function canonicalRoleLabel(kind, structure) {
  const singular = {
    program_outcome: "Program outcome",
    program_indicator: "Program indicator",
    course_outcome: "Course outcome",
    course_indicator: "Course indicator",
    course_metadata: "Course metadata",
    locked_field: "Field",
  }[kind];
  if (singular) return singular;
  const manifest = buildManagedManifest(structure);
  const entry = [...manifest.program, ...manifest.readOnlyMetadata,
    ...manifest.courseCollections.flatMap(collection => collection.fields)]
    .find(candidate => candidate.kind === kind);
  return entry?.label ?? "Section";
}

function loopFor(structure, key) {
  return (structure?.loops ?? []).find(loop => loop.name === key) ?? null;
}

// The shipped template declares the CO/CI loop itself as course_outcomes; an
// alignment table that merely carries a course-outcome column is not canonical.
function isCanonicalCourseCollection(structure, key) {
  const loop = loopFor(structure, key);
  if (!loop) return false;
  return declaredRole(loop) === "course_outcomes" || loop.name === "course_outcomes";
}

function hasBothCourseKinds(collection) {
  const kinds = new Set(collection.fields.map(field => field.kind));
  return kinds.has("course_outcome") && kinds.has("course_indicator");
}

// Tie-break order:
//   1. the one collection the classifier explicitly named;
//   2. a collection carrying BOTH the outcome and indicator columns (the CO/CI
//      table, not an alignment summary);
//   3. a canonical course_outcomes loop;
//   4. otherwise every matching collection is a genuine ambiguity.
function chooseCourseCollection({ matching, structure, targetKeys }) {
  const named = matching.filter(collection => targetKeys.has(collection.key));
  if (named.length > 0) return named;
  const both = matching.filter(hasBothCourseKinds);
  if (both.length === 1) return both;
  if (both.length > 1) {
    const canonicalBoth = both.filter(collection => isCanonicalCourseCollection(structure, collection.key));
    return canonicalBoth.length === 1 ? canonicalBoth : both;
  }
  const canonical = matching.filter(collection => isCanonicalCourseCollection(structure, collection.key));
  return canonical.length > 0 ? canonical : matching;
}

// A whole collection is locked when the marker holds no rows (an intentionally
// locked, empty table), is not a row array, or pins every course column in
// every row. Any other marker is a column-level partial lock.
function isWholeCollectionLock(lockedFields, loop) {
  if (!Object.hasOwn(lockedFields ?? {}, loop?.name)) return false;
  const marker = lockedFields[loop.name];
  if (!Array.isArray(marker) || marker.length === 0) return true;
  const courseColumns = (loop.fields ?? []).filter(field => courseFieldKind(field));
  if (courseColumns.length === 0) return true;
  const pinned = pinnedLoopFieldNames(loop, lockedFields);
  return courseColumns.every(field => pinned.has(field.name));
}

// A collection whose course column the fixed mapping pins is still a typed
// course collection; for that column it is locked, not unmapped. Reads the
// structure directly (not the manifest) because the pinning is exactly what
// removed the column there.
function pinnedCourseCollection(entity, structure, lockedFields, targetKeys) {
  const matching = (structure?.loops ?? []).flatMap(loop => {
    if (!Object.hasOwn(lockedFields ?? {}, loop.name)) return [];
    const pinned = pinnedLoopFieldNames(loop, lockedFields);
    if (pinned.size === 0) return [];
    const fields = (loop.fields ?? []).filter(field =>
      pinned.has(field.name) && courseFieldKind(field) === entity.kind);
    return fields.length === 0 ? [] : [{ key: loop.name, label: entryLabel(loop) || loop.name, fields, loop }];
  });
  if (matching.length === 0) return null;
  const [collection] = chooseCourseCollection({ matching, structure, targetKeys });
  // A whole-collection lock names the table; a partial one names the column.
  const label = isWholeCollectionLock(lockedFields, collection.loop)
    ? collection.label
    : entryLabel(collection.fields[0]);
  return { verdict: "locked_collection", entity, section: collection.key, label };
}

function resolveCourseEntity(entity, structure, currentContents, { lockedFields = {}, targetKeys = new Set() } = {}) {
  const manifest = buildManagedManifest(structure, { lockedFields });
  const matching = manifest.courseCollections.filter(collection =>
    collection.fields.some(field => field.kind === entity.kind));
  if (matching.length === 0) {
    // Either the whole collection is locked or every one of its course columns
    // is pinned, so it dropped out of the manifest. A locked table is locked;
    // a column-pinned table is only locked for the pinned column below.
    const pinned = pinnedCourseCollection(entity, structure, lockedFields, targetKeys);
    if (pinned) return pinned;
    return { verdict: "unmapped", entity };
  }

  const candidates = chooseCourseCollection({ matching, structure, targetKeys });
  if (candidates.length > 1) {
    return {
      verdict: "ambiguous",
      entity,
      candidates: candidates.map(collection => ({
        key: collection.key,
        label: collection.label,
        field: collection.fields.find(field => field.kind === entity.kind)?.label ?? null,
      })),
    };
  }

  const [collection] = candidates;
  const loop = loopFor(structure, collection.key);
  // A locked collection is locked even when every column still looks editable.
  if (isWholeCollectionLock(lockedFields, loop)) {
    return { verdict: "locked_collection", entity, section: collection.key, label: collection.label };
  }

  const field = collection.fields.find(candidate => candidate.kind === entity.kind);
  // The manifest only offers unlocked columns, so a missing field is one the DB
  // snapshot pins. That is a locked column, not an unmapped request.
  if (!field) {
    const pinned = pinnedCourseCollection(entity, structure, lockedFields, targetKeys);
    if (pinned) return pinned;
    const lockedField = (loop?.fields ?? []).find(candidate => courseFieldKind(candidate) === entity.kind);
    if (lockedField) {
      return {
        verdict: "locked_collection",
        entity,
        section: collection.key,
        label: entryLabel(lockedField) || collection.label,
      };
    }
    return { verdict: "unmapped", entity };
  }
  if (entity.ordinal != null) {
    const rows = currentContents?.[collection.key];
    const rowCount = Array.isArray(rows) ? rows.length : 0;
    if (!Array.isArray(rows) || entity.ordinal > rowCount) {
      return {
        verdict: "out_of_range",
        entity,
        section: collection.key,
        field,
        max: rowCount,
      };
    }
  }
  return { verdict: "ok", entity, section: collection.key, field };
}

function matchProgramEntry(entries, entity) {
  const phrase = normalizeText(entity.phrase);
  return entries.find(entry => entry.kind === entity.kind ||
    normalizeText(entry.key) === phrase || normalizeText(entry.label) === phrase) ?? null;
}

function matchMetadataEntry(entries, entity) {
  const phrase = normalizeText(entity.phrase);
  const matched = entries.find(entry =>
    (entity.metadataField && entry.metadataField === entity.metadataField) ||
    normalizeText(entry.key) === phrase || normalizeText(entry.label) === phrase);
  if (matched) return matched;
  // A metadata entity that named no field still matches a template that does
  // manage course metadata; an empty manifest (legacy role-less shape) does not.
  // Do not borrow the first entry's label: a generic "course metadata" request
  // must stay generic, not become a course-title request.
  return entity.metadataField || entries.length === 0
    ? null
    : { kind: "course_metadata", metadataField: "other", label: null };
}

/**
 * Resolve the classifier's typed entities against the template.
 * Precedence: LOCKED > READ_ONLY_METADATA > OUT_OF_RANGE > AMBIGUOUS > FIXED > UNMAPPED > OK.
 * A kind alone is not proof: the template must declare a matching managed entry,
 * otherwise the request falls through to the ordinary target/operations path.
 *
 * @param {{raw?: object, structure?: object, currentContents?: object, selectedProgramOutcomes?: Array, lockedFields?: object}} params
 * @returns {{verdict: string}}
 */
function resolveRequestEntities({
  raw,
  structure,
  currentContents,
  selectedProgramOutcomes = [],
  lockedFields = {},
}) {
  const named = Array.isArray(raw?.namedEntities) ? raw.namedEntities : [];
  const hasFixedSignal = (raw?.fixedTargets?.length ?? 0) > 0 ||
    (raw?.targets?.length ?? 0) > 0 ||
    (raw?.unresolvedTargets?.length ?? 0) > 0;
  if (named.length === 0 && !hasFixedSignal) return { verdict: "ok" };

  const manifest = buildManagedManifest(structure, { lockedFields });
  const targetKeys = new Set((raw?.targets ?? []).flatMap(target => target.keys ?? []));

  const program = named.find(entity => entity.kind === "program_outcome" || entity.kind === "program_indicator");
  if (program) {
    const matched = matchProgramEntry(manifest.program, program);
    if (matched) {
      const selectedCount = Array.isArray(selectedProgramOutcomes) ? selectedProgramOutcomes.length : 0;
      return { verdict: "locked", entity: program, entry: matched, selectedCount };
    }
    // No managed program entry in this template: do not invent a refusal.
  }

  const metadata = named.find(entity => entity.kind === "course_metadata");
  if (metadata) {
    // A classifier can call a custom fixed signatory "course_metadata"
    // because its valueSource is program/course. The DB label still wins when
    // it names a fixed entry, so the refusal says "fixed", not the generic
    // metadata message.
    const fixed = resolveFixedEntity({ raw, structure, lockedFields });
    if (fixed) return fixed;
    const matched = matchMetadataEntry(manifest.readOnlyMetadata, metadata);
    if (matched) {
      return {
        verdict: "read_only",
        entity: metadata,
        metadataField: metadata.metadataField ?? matched.metadataField ?? "other",
        label: matched.label ?? null,
      };
    }
    // No managed metadata entry: fall through to the ordinary target mapping.
  }

  const rank = { ok: 0, unmapped: 1, ambiguous: 2, out_of_range: 3, locked_collection: 4 };
  let worst = { verdict: "ok" };
  let resolvedOk = null;
  for (const entity of named.filter(candidate =>
    candidate.kind === "course_outcome" || candidate.kind === "course_indicator")) {
    const resolved = resolveCourseEntity(entity, structure, currentContents, { lockedFields, targetKeys });
    if (resolved.verdict === "ok") resolvedOk = resolved;
    else if (resolved.verdict === "locked_collection") return resolved;
    else if (rank[resolved.verdict] > rank[worst.verdict]) worst = resolved;
  }
  if (worst.verdict !== "ok") return worst;

  // A fixed custom scalar/table is not part of the editable catalogue, but it
  // is still a typed target. Resolve it before falling through to the generic
  // unresolved/unknown path so a compound request can name its editable half.
  const fixed = resolveFixedEntity({ raw, structure, lockedFields });
  if (fixed) return fixed;

  if (resolvedOk) return resolvedOk;

  const unknown = named.find(entity => entity.kind === "unknown");
  if (unknown) return { verdict: "unmapped", entity: unknown };

  // syllabus_section is handled by the classifier's targets; anything else the
  // schema does not know is ignored rather than guessed.
  return { verdict: "ok" };
}

function metadataNoun(metadataField) {
  if (metadataField === "description") return "course description";
  if (metadataField === "title") return "course title";
  if (metadataField === "code") return "course code";
  return "course metadata";
}

/**
 * Instructor-facing message and clarification descriptor for one verdict.
 * @param {{verdict: string, entity?: object, section?: string, label?: string, max?: number, candidates?: Array, metadataField?: string, selectedCount?: number}} verdict
 */
function entityClarification(verdict) {
  if (verdict?.verdict === "locked") {
    const kind = verdict.entity?.kind;
    if (kind === "locked_field") {
      return {
        message: "This field is locked and SAM cannot edit it here. Update the source that owns it, then regenerate.",
        clarificationKind: "locked_field",
        clarificationAction: { type: "locked_field", entityKind: kind, ordinal: null },
      };
    }
    const noun = kind === "program_indicator" ? "Program indicator" : "Program outcome";
    const ordinal = verdict.entity?.ordinal;
    const subject = Number.isInteger(ordinal) ? `${noun} ${ordinal}` : `The ${noun.toLowerCase()}`;
    let message = `${subject} is program-managed and locked. SAM cannot edit program outcomes or indicators here. Update the program standards, then regenerate.`;
    if (Number.isInteger(ordinal) && verdict.selectedCount > 0 && ordinal > verdict.selectedCount) {
      message += ` This draft selects ${verdict.selectedCount} program outcome${verdict.selectedCount === 1 ? "" : "s"}.`;
    }
    return {
      message,
      clarificationKind: "locked_field",
      clarificationAction: { type: "locked_field", entityKind: kind ?? "program_outcome", ordinal: ordinal ?? null },
    };
  }

  if (verdict?.verdict === "read_only") {
    const metadataField = verdict.metadataField ?? "other";
    const noun = metadataNoun(metadataField);
    const subject = metadataField === "other" ? "This field" : `The ${noun}`;
    return {
      message: `${subject} is course metadata, not a syllabus section. Update it in the course record; SAM cannot edit it here.`,
      clarificationKind: "read_only_metadata",
      clarificationAction: { type: "read_only_metadata", metadataField },
    };
  }

  if (verdict?.verdict === "locked_collection") {
    const label = verdict.label ?? "The requested section";
    return {
      message: `${label} is locked in this template, so SAM cannot edit it here. Unlock the field or update its source, then regenerate.`,
      clarificationKind: "locked_field",
      clarificationAction: { type: "locked_field", entityKind: "locked_field", section: verdict.section ?? null },
    };
  }

  if (verdict?.verdict === "fixed") {
    const label = verdict.label ?? "The requested field";
    return {
      message: `${label} is fixed by this template's locked mapping, so SAM cannot edit it here. Update its source or unlock it, then regenerate.`,
      clarificationKind: "locked_field",
      clarificationAction: {
        type: "locked_field",
        entityKind: "locked_field",
        section: verdict.section ?? null,
        field: verdict.field ?? null,
      },
    };
  }

  if (verdict?.verdict === "out_of_range") {
    const noun = canonicalRoleLabel(verdict.entity?.kind, null);
    const ordinal = verdict.entity?.ordinal;
    const max = Number.isInteger(verdict.max) ? verdict.max : 0;
    const rows = `${noun.toLowerCase()} row${max === 1 ? "" : "s"}`;
    const next = max > 0 ? `Select row 1-${max}.` : "Add a row first.";
    return {
      message: `${noun} ${ordinal} does not exist; this syllabus has ${max} ${rows}. ${next}`,
      clarificationKind: "out_of_range",
      clarificationAction: { type: "out_of_range", entityKind: verdict.entity?.kind ?? null, ordinal: ordinal ?? null, rowCount: max },
    };
  }

  if (verdict?.verdict === "ambiguous") {
    const noun = canonicalRoleLabel(verdict.entity?.kind, null).toLowerCase();
    const labels = (verdict.candidates ?? []).map(candidate =>
      candidate.field ? `${candidate.label} (${candidate.field})` : candidate.label);
    return {
      message: `The request could match more than one ${noun}: ${labels.join(", ")}. Which should I update?`,
      clarificationKind: "ambiguous_target",
      clarificationAction: { type: "ambiguous_target", candidates: verdict.candidates ?? [] },
    };
  }

  if (verdict?.verdict === "unmapped") {
    return {
      message: `I could not map "${verdict.entity?.phrase ?? ""}" to a syllabus section. Select the section or name it more specifically.`,
      clarificationKind: "unmapped_target",
      clarificationAction: { type: "unmapped_target", phrase: verdict.entity?.phrase ?? null },
    };
  }

  return {
    message: "I could not determine which syllabus section to update. Select a section or name the content to change.",
    clarificationKind: "unmapped_target",
    clarificationAction: { type: "unmapped_target", phrase: null },
  };
}

module.exports = {
  buildManagedManifest,
  resolveRequestEntities,
  entityClarification,
  canonicalRoleLabel,
  COURSE_FIELD_KINDS,
  COURSE_METADATA_BINDINGS,
};
