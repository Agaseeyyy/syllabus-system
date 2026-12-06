"use strict";

// Typed entity resolution for the request-guard lane. The classifier says WHAT
// the instructor named (program outcome, course metadata, course indicator);
// this module only compares that kind against template metadata and row counts.
// No instruction prose is ever matched, so English, Tagalog and abbreviations
// resolve through the same rules.

const { isAiEditableTemplateField } = require("@syllabus-system/shared");

// Mirrors templates/analysis/bindings COURSE_INFO_BINDINGS. Kept local so this
// resolver (and its unit tests) never load the templates module or a database
// client; it is a static vocabulary, not a second source of truth.
const COURSE_METADATA_BINDINGS = new Set([
  "course_title",
  "course_code",
  "degree_program",
  "credit_units",
  "course_description",
  "prerequisites",
  "semester",
  "academic_year",
  "instructor_email",
  "contact_hours_lec",
  "contact_hours_lab",
  "consultation_hours",
  "sdg_focus",
]);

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

const PROGRAM_ROLES = new Set([...PROGRAM_ROLE_KINDS.keys()]);

function declaredRole(entry) {
  return entry?.semantic?.role ?? entry?.binding ?? null;
}

function entryLabel(entry) {
  return entry?.label ?? entry?.title ?? entry?.name ?? "";
}

function programKindOf(entry) {
  const kind = PROGRAM_ROLE_KINDS.get(declaredRole(entry));
  if (kind) return kind;
  // A program-sourced LOOP without a declared role is the program outcome table
  // (legacy analysis). A program-sourced scalar is a sign-off/fixed field, not
  // a program outcome, so it must not be named as one.
  return entry?.valueSource === "program" && Array.isArray(entry.fields) ? "program_outcome" : null;
}

function metadataKindOf(entry) {
  const role = declaredRole(entry);
  const binding = entry?.binding ?? null;
  const isMetadata = entry?.valueSource === "course" ||
    COURSE_METADATA_BINDINGS.has(role) || COURSE_METADATA_BINDINGS.has(binding) ||
    METADATA_FIELD_BY_BINDING.has(role) || METADATA_FIELD_BY_BINDING.has(binding);
  if (!isMetadata) return null;
  return {
    kind: "course_metadata",
    // The declared semantic role may be a generic label while the binding still
    // names the metadata field, so check both.
    metadataField: METADATA_FIELD_BY_BINDING.get(binding) ?? METADATA_FIELD_BY_BINDING.get(role) ?? "other",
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
    const programKind = programKindOf(entry);
    const programEntry = Boolean(programKind) || (entry.valueSource === "program" && Array.isArray(entry.fields));
    if (programEntry) {
      const fields = Array.isArray(entry.fields) ? entry.fields : [];
      const fieldKinds = fields
        .map(field => ({ field, kind: PROGRAM_ROLE_KINDS.get(declaredRole(field)) }))
        .filter(item => item.kind);
      if (fieldKinds.length > 0) {
        for (const { field, kind } of fieldKinds) {
          pushProgram(`${entry.name}.${field.name}`, entryLabel(field), kind);
        }
      } else {
        const kind = programKind ?? "program_outcome";
        // A lockedFields key pins a program entry even when a re-analysis lost
        // the source/role flags. It stays listed as program-managed.
        const pinned = lockedNames.has(entry.name) || !programKind;
        if (programKind || pinned) pushProgram(entry.name, entryLabel(entry), kind);
      }
      continue;
    }

    const metadata = metadataKindOf(entry);
    if (metadata) {
      readOnlyMetadata.push({
        key: entry.name,
        label: entryLabel(entry) || entry.name,
        kind: metadata.kind,
        metadataField: metadata.metadataField,
      });
      continue;
    }

    const fields = Array.isArray(entry.fields) ? entry.fields : [];
    const courseFields = fields
      .filter(field => isAiEditableTemplateField(field, entry))
      .map(field => ({ field, kind: COURSE_FIELD_KINDS.get(declaredRole(field)) }))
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

function resolveCourseEntity(entity, structure, currentContents) {
  const manifest = buildManagedManifest(structure);
  const matching = manifest.courseCollections.filter(collection =>
    collection.fields.some(field => field.kind === entity.kind));
  if (matching.length === 0) return { verdict: "unmapped", entity };

  const canonical = matching.filter(collection => isCanonicalCourseCollection(structure, collection.key));
  const candidates = canonical.length > 0 ? canonical : matching;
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
  const field = collection.fields.find(candidate => candidate.kind === entity.kind);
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

/**
 * Resolve the classifier's typed entities against the template.
 * Precedence: LOCKED > READ_ONLY_METADATA > OUT_OF_RANGE > AMBIGUOUS > UNMAPPED > OK.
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
  if (named.length === 0) return { verdict: "ok" };

  const program = named.find(entity => entity.kind === "program_outcome" || entity.kind === "program_indicator");
  if (program) {
    const selectedCount = Array.isArray(selectedProgramOutcomes) ? selectedProgramOutcomes.length : 0;
    return { verdict: "locked", entity: program, selectedCount };
  }

  const metadata = named.find(entity => entity.kind === "course_metadata");
  if (metadata) {
    const manifest = buildManagedManifest(structure, { lockedFields });
    const entry = manifest.readOnlyMetadata.find(candidate =>
      candidate.metadataField === metadata.metadataField) ?? manifest.readOnlyMetadata[0] ?? null;
    return {
      verdict: "read_only",
      entity: metadata,
      metadataField: metadata.metadataField ?? entry?.metadataField ?? "other",
      label: entry?.label ?? null,
    };
  }

  const rank = { ok: 0, unmapped: 1, ambiguous: 2, out_of_range: 3 };
  let worst = { verdict: "ok" };
  let resolvedOk = null;
  for (const entity of named.filter(candidate =>
    candidate.kind === "course_outcome" || candidate.kind === "course_indicator")) {
    const resolved = resolveCourseEntity(entity, structure, currentContents);
    if (resolved.verdict === "ok") resolvedOk = resolved;
    else if (rank[resolved.verdict] > rank[worst.verdict]) worst = resolved;
  }
  if (worst.verdict !== "ok") return worst;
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
 * @param {{verdict: string, entity?: object, section?: string, max?: number, candidates?: Array, metadataField?: string, selectedCount?: number}} verdict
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
  PROGRAM_ROLES,
  COURSE_FIELD_KINDS,
  COURSE_METADATA_BINDINGS,
};
