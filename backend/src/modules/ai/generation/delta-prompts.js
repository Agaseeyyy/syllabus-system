"use strict";

const { z } = require("zod");
const { getTopicContentField, TOPIC_SDG_IDS } = require("@syllabus-system/shared");
const { learningPlanColumnRoles } = require("../../templates");
const { stripCitationWorkingState } = require("../references/plan-topics");
const {
  ROW_TYPE_FIELD,
  NORMAL_WEEK_ROW_TYPE,
  CARE_WEEK_ROW_TYPE,
} = require("../../templates");

/**
 * Delta-only prompts and schemas for authorized update runs.
 *
 * An update call must return ONLY the content the instructor authorized. The
 * draft already holds everything else, so re-emitting it is not context but a
 * write attempt: it is what turns a suggestion into a silent rewrite. These
 * builders hand the model the real template fields, the canonical course
 * context, and a schema that rejects anything outside the authorized target —
 * old rows, extra keys, blank cells, padding, truncation.
 */

function fieldLabel(field) {
  if (typeof field === "string") return field;
  const label = field?.label || field?.name || "";
  return field?.semantic?.confirmed ? `${label} (saved role: ${field.semantic.role})` : label;
}

function deltaFieldNames(loop) {
  return [
    ...new Set(
      (loop?.fields ?? [])
        .map((f) => (typeof f === "string" ? f : f?.name))
        .filter(Boolean),
    ),
    ...(getTopicContentField(loop) ? [TOPIC_SDG_IDS] : []),
  ];
}

// The references column of a loop row is server-owned: weekly citations are
// planned by the citation path, and on a full-section regenerate the merger
// restores each saved row's citation. Declared through a confirmed semantic
// role or a binding first; a plain semantic role is the fallback for loops that
// declare the role without confirming it.
function referencesFieldNameOf(loop) {
  return learningPlanColumnRoles(loop).referencesField
    ?? (loop?.fields ?? []).find(
      (field) => typeof field !== "string" && field?.semantic?.role === "references",
    )?.name
    ?? null;
}

// APPEND has no saved bibliography, while REGENERATE and REPLACE keep saved
// citations through the merger: requiring a non-empty references cell forces
// fabrication or burns retry budget. authorization.fields cannot express a
// citation-specific grant, so REPLACE never asks for the column either.
// APPEND's role lookup stays exactly as in 9740db09; the regenerate helper also
// accepts a loop that declares the references role without confirming it.
function appendFieldNames(loop) {
  const referencesField = learningPlanColumnRoles(loop).referencesField;
  return deltaFieldNames(loop).filter(name => name !== referencesField);
}

function regenerateFieldNames(loop) {
  const referencesField = referencesFieldNameOf(loop);
  const names = deltaFieldNames(loop);
  return referencesField ? names.filter(name => name !== referencesField) : names;
}

function rowShapeOf(fieldNames, { optionalFields = [] } = {}) {
  const optional = new Set(optionalFields);
  const rowShape = {};
  for (const name of fieldNames) {
    if (name === ROW_TYPE_FIELD) {
      const rowType = z.enum([NORMAL_WEEK_ROW_TYPE, CARE_WEEK_ROW_TYPE], {
        errorMap: () => ({
          message: `"${ROW_TYPE_FIELD}" must be "${NORMAL_WEEK_ROW_TYPE}" or "${CARE_WEEK_ROW_TYPE}"`,
        }),
      });
      rowShape[name] = optional.has(name) ? rowType.optional() : rowType;
      continue;
    }
    // An optional field is server-owned: omitted OR empty both mean "keep the
    // saved value". Wrapping the required min(1) string in .optional() would
    // still reject an explicit empty cell and burn a repair retry.
    rowShape[name] = optional.has(name)
      ? z.string().optional()
      : z.string({
          required_error: `Each new row must carry "${name}".`,
        }).min(1, `Each new row must carry a non-empty "${name}".`);
  }
  return rowShape;
}

function shapeLinesOf(fieldNames) {
  return fieldNames.map((n) => `    "${n}": "..."`).join(",\n");
}

/**
 * Strict schema for one APPEND delta: `{ newRows: [...] }`.
 * Every editable template field is required and non-empty, unknown keys are
 * rejected (a re-emitted section array is an unknown key at this level), and the
 * array floor is the instructor's stated quantity — never a template default.
 */
function buildAppendDeltaSchema(loop, { minimumAdditions = 1 } = {}) {
  const fieldNames = appendFieldNames(loop);
  if (fieldNames.length === 0) {
    throw new Error(`Section "${loop?.name ?? "?"}" has no editable template fields.`);
  }
  const floor = Math.max(1, Number(minimumAdditions) || 1);
  return z
    .object({
      newRows: z
        .array(z.object(rowShapeOf(fieldNames)).strict(), {
          required_error: 'APPEND output must be an object with a "newRows" array.',
        })
        .min(floor, `At least ${floor} new row(s) required.`),
    })
    .strict();
}

/**
 * `{ row: {...} }` — one identified row replaced. The caller passes only the
 * editable fields, so references may be in the shape; it stays optional so a
 * non-compliant empty cell is parsed rather than retried. The prompt never
 * asks for it and the merger always restores the saved citation.
 */
function buildReplaceRowDeltaSchema(loop) {
  const fieldNames = deltaFieldNames(loop);
  if (fieldNames.length === 0) {
    throw new Error(`Section "${loop?.name ?? "?"}" has no editable template fields.`);
  }
  const referencesField = referencesFieldNameOf(loop);
  const optionalFields = referencesField && fieldNames.includes(referencesField)
    ? [referencesField]
    : [];
  return z
    .object({ row: z.object(rowShapeOf(fieldNames, { optionalFields })).strict() })
    .strict();
}

/**
 * `{ patch: {...} }` — exactly the authorized columns of the authorized row.
 * Any other key (including an unauthorized column) fails the schema.
 */
function buildCellsDeltaSchema(fieldNames) {
  const names = [...new Set(fieldNames ?? [])].filter((n) => n && n !== ROW_TYPE_FIELD);
  if (names.length === 0) {
    throw new Error("A cell-scoped edit needs at least one authorized column.");
  }
  const patch = {};
  for (const name of names) {
    patch[name] = z.string({
      required_error: `The authorized column "${name}" must be returned.`,
    }).min(1, `The authorized column "${name}" cannot be blank.`);
  }
  return z.object({ patch: z.object(patch).strict() }).strict();
}

/**
 * `{ rows: [...] }` — an authorized whole-section rewrite, no coercion. Only
 * the teaching cells are required; references is optional because the merger
 * restores saved citations per row. The model is never asked to write it.
 */
function buildRowsDeltaSchema(loop, { minimumAdditions = 1 } = {}) {
  const fieldNames = regenerateFieldNames(loop);
  if (fieldNames.length === 0) {
    throw new Error(`Section "${loop?.name ?? "?"}" has no editable template fields.`);
  }
  const referencesField = referencesFieldNameOf(loop);
  const optionalFields = referencesField ? [referencesField] : [];
  const shapeNames = [...fieldNames, ...optionalFields];
  const floor = Math.max(1, Number(minimumAdditions) || 1);
  return z
    .object({
      rows: z
        .array(z.object(rowShapeOf(shapeNames, { optionalFields })).strict(), {
          required_error: 'Section output must be an object with a "rows" array.',
        })
        .min(floor, `At least ${floor} row(s) required.`),
    })
    .strict();
}

/** `{ newText: "..." }` / `{ text: "..." }` — one authorized string payload. */
function buildTextDeltaSchema(key = "newText") {
  return z
    .object({
      [key]: z.string({
        required_error: `Output must be an object with a "${key}" string.`,
      }).min(1, `"${key}" must be non-empty.`),
    })
    .strict();
}

/**
 * Rubric criterion rows. Descriptor keys are the rubric's ACTUAL level columns,
 * so an invented level, a dropped level or a re-serialized table fails the
 * schema instead of producing a misaligned row.
 */
function buildRubricCriterionDeltaSchema(levelNames = [], { minimumAdditions = 1 } = {}) {
  if (levelNames.length === 0) {
    throw new Error("A rubric criterion needs at least one existing level column.");
  }
  const descriptors = {};
  for (const level of levelNames) {
    descriptors[level] = z
      .string({ required_error: `The "${level}" descriptor is required.` })
      .min(1, `The "${level}" descriptor cannot be blank.`);
  }
  const floor = Math.max(1, Number(minimumAdditions) || 1);
  return z
    .object({
      criteria: z
        .array(
          z
            .object({
              criterionName: z
                .string({ required_error: "Each criterion needs a name." })
                .min(1, "Each criterion needs a non-empty name."),
              descriptors: z.object(descriptors).strict(),
            })
            .strict(),
          { required_error: 'Rubric output must be an object with a "criteria" array.' },
        )
        .min(floor, `At least ${floor} new criterion (rubric row(s)) required.`),
    })
    .strict();
}

/** `{ levels: [{ levelName, levelDescriptors }] }` — one descriptor per actual criterion. */
function buildRubricLevelDeltaSchema(criterionNames = [], { minimumAdditions = 1 } = {}) {
  if (criterionNames.length === 0) {
    throw new Error("A rubric level needs at least one existing criterion row.");
  }
  const levelDescriptors = {};
  for (const criterion of criterionNames) {
    levelDescriptors[criterion] = z
      .string({ required_error: `The level descriptor for criterion "${criterion}" is required.` })
      .min(1, `The level descriptor for criterion "${criterion}" cannot be blank.`);
  }
  const floor = Math.max(1, Number(minimumAdditions) || 1);
  return z
    .object({
      levels: z
        .array(
          z
            .object({
              levelName: z
                .string({ required_error: "Each level needs a name." })
                .min(1, "Each level needs a non-empty name."),
              levelDescriptors: z.object(levelDescriptors).strict(),
            })
            .strict(),
          { required_error: 'Rubric output must be an object with a "levels" array.' },
        )
        .min(floor, `At least ${floor} new level(s) required.`),
    })
    .strict();
}

/** `{ citations: [...] }` — citation entries, floored at the requested count. */
function buildReferencesDeltaSchema({ minimumAdditions = 1, refIds = false } = {}) {
  const floor = Math.max(1, Number(minimumAdditions) || 1);
  return z
    .object({
      [refIds ? "refIds" : "citations"]: z
        .array(
          z.string({ required_error: "Each reference must be a citation string." }).min(
            1,
            "Each reference must be a non-empty citation.",
          ),
          { required_error: 'References output must be an object with a "citations" array.' },
        )
        .min(floor, `At least ${floor} new reference(s) required.`),
    })
    .strict();
}

function rubricLevelsLine(levelNames) {
  return levelNames.map((n) => `"${n}"`).join(", ");
}

/** APPEND rubric criteria: one row per criterion, a descriptor per real level. */
function buildRubricCriterionPrompt({
  targetSection,
  levelNames = [],
  criteriaHeader = "Criteria",
  minimumAdditions = 1,
  instruction = "",
  existingText = "",
  course = {},
  constraints = {},
  authorizationSummary = null,
}) {
  const floor = Math.max(1, Number(minimumAdditions) || 1);
  return buildDeltaPrompt({
    heading: `TASK: APPEND RUBRIC CRITERIA ONLY — add ${floor} new row(s) under the "${criteriaHeader}" column of the rubric table in "${targetSection}".`,
    outputShape: `{"criteria":[{"criterionName":"...","descriptors":{${levelNames
      .map((n) => `"${n}":"..."`)
      .join(",")}}]}`,
    hardRules: [
      `Emit ONLY the new criteria — at least ${floor} — each with a "criterionName" and one descriptor per level column (${rubricLevelsLine(levelNames)}).`,
      "Never return the existing table, its rows, its headers, or the surrounding paragraphs.",
      "A missing, blank or renamed level descriptor makes the whole answer invalid; no other descriptor key is accepted.",
      "Write plain text only — no HTML markup, no line breaks inside a descriptor.",
      "Every criterion must be assessable on this course's actual work, phrased so each level differs in observable quality.",
    ],
    authorizationSummary:
      authorizationSummary ??
      `add new criterion rows to the rubric table in "${targetSection}"; every existing cell stays byte-identical`,
    instruction,
    existingValue: existingText,
    course,
    constraints,
  });
}

/** APPEND rubric levels: one new column, a descriptor for every real criterion. */
function buildRubricLevelPrompt({
  targetSection,
  criterionNames = [],
  minimumAdditions = 1,
  instruction = "",
  existingText = "",
  course = {},
  constraints = {},
  authorizationSummary = null,
}) {
  const floor = Math.max(1, Number(minimumAdditions) || 1);
  return buildDeltaPrompt({
    heading: `TASK: APPEND RUBRIC LEVEL COLUMN(S) ONLY — add ${floor} new level(s) to the rubric table in "${targetSection}".`,
    outputShape: `{"levels":[{"levelName":"...","levelDescriptors":{${criterionNames
      .map((n) => `"${n}":"..."`)
      .join(",")}}]}`,
    hardRules: [
      `Emit ONLY the new level(s) — at least ${floor} — each with a "levelName" and one descriptor per existing criterion (${criterionNames.map((n) => `"${n}"`).join(", ")}).`,
      "Never return the existing table, its rows, or its headers.",
      "A missing, blank or renamed criterion descriptor makes the whole answer invalid; no other descriptor key is accepted.",
      "Write plain text only — no HTML markup.",
      "The new level must sit on the same quality scale as the existing columns, neither harsher nor vaguer than they are.",
    ],
    authorizationSummary:
      authorizationSummary ??
      `add new level column(s) to the rubric table in "${targetSection}"; every existing cell stays byte-identical`,
    instruction,
    existingValue: existingText,
    course,
    constraints,
  });
}

/**
 * APPEND references: citations copied from the catalog results the tool
 * returns in this very call. Nothing may come from memory.
 */
function buildReferencesPrompt({
  targetSection,
  minimumAdditions = 1,
  instruction = "",
  existingText = "",
  course = {},
  constraints = {},
  authorizationSummary = null,
  topics = [],
  catalogEntries = null,
}) {
  const floor = Math.max(1, Number(minimumAdditions) || 1);
  return buildDeltaPrompt({
    heading: `TASK: APPEND REFERENCES ONLY — add ${floor} new citation entries to the reference list in "${targetSection}".`,
    outputShape: catalogEntries ? '{"refIds":["ID returned by the server catalog"]}' : '{"citations":["Authors. Year. Title. Publisher."]}',
    hardRules: catalogEntries ? [
      `Select at least ${floor} distinct RefIds from the SERVER-VERIFIED CATALOG below. Return only the refIds array, never citation text.`,
      "The server resolves citation text from those IDs. Do not invent IDs, call tools, or repeat existing references.",
      `SERVER-VERIFIED CATALOG: ${JSON.stringify(catalogEntries)}`,
    ] : [
      `Call the lookupBook tool for this course's topic(s)${topics.length > 0 ? ` (${topics.join(", ")})` : ""} before answering, then return at least ${floor} citations copied from what it actually returned.`,
      "Every citation must be one complete bibliographic line from those results, with the year shown by the tool and its URL or DOI kept unchanged.",
      "Never write a book, author, year or publisher from memory, and never pad the list: if the tool returned nothing, return fewer entries and the run will be rejected rather than shipped with unverifiable references.",
      "Do not repeat entries the section already lists, and do not re-emit the existing list.",
    ],
    authorizationSummary:
      authorizationSummary ??
      `append new citation entries to the reference list in "${targetSection}"; existing entries stay byte-identical`,
    instruction,
    existingValue: existingText,
    course,
    constraints,
  });
}

function fieldGuideOf(loop, allowedNames = null) {
  const allowed = allowedNames ? new Set(allowedNames) : null;
  return (loop?.fields ?? [])
    .filter((f) => !allowed || allowed.has(typeof f === "string" ? f : f?.name))
    .map((f) => {
      const name = typeof f === "string" ? f : f?.name;
      const label = fieldLabel(f);
      if (name === ROW_TYPE_FIELD) {
        return `    "${name}": one of "${NORMAL_WEEK_ROW_TYPE}" or "${CARE_WEEK_ROW_TYPE}"`;
      }
      return `    "${name}": ${label && label !== name ? `${label} — ` : ""}non-empty text`;
    })
    .join("\n");
}

function courseContextOf(course) {
  const lines = [
    course?.courseCode ? `Course code: ${course.courseCode}` : null,
    course?.title ? `Course title: ${course.title}` : null,
    course?.description ? `Course description: ${course.description}` : null,
  ].filter(Boolean);
  return lines.length > 0 ? lines.join("\n") : "(no course context)";
}

function constraintLinesOf(constraints = {}) {
  const lines = [];
  if (Number.isInteger(constraints.termWeeks)) {
    lines.push(
      `- Weeks must fall inside Week 1 to Week ${constraints.termWeeks} (authoritative term length for this course).`,
    );
  }
  if (Array.isArray(constraints.careWeeks) && constraints.careWeeks.length > 0) {
    const many = constraints.careWeeks.length > 1;
    lines.push(
      `- Week${many ? "s" : ""} ${constraints.careWeeks.join(", ")} ${many ? "are" : "is"} institutional CARE week${many ? "s" : ""}: no instructional activity may be scheduled there; mark a row "${CARE_WEEK_ROW_TYPE}" only when the row IS the CARE week.`,
    );
  }
  lines.push(
    "- Ground every topic in the course context above. Do not invent concepts, instructors, resources, or dates outside it.",
  );
  return lines;
}

function readOnlyValueOf(value) {
  // Saved learning-plan rows carry the citation review's own records. They are
  // authoritative text the model must keep consistent with, not content to
  // read: the review state is server-side and can dwarf the section itself.
  const modelFacing = stripCitationWorkingState(value);
  if (Array.isArray(modelFacing)) return modelFacing.length > 0 ? JSON.stringify(modelFacing, null, 2) : "(the section is empty)";
  if (typeof modelFacing === "string") return modelFacing.trim() !== "" ? modelFacing : "(the section is empty)";
  return "(no saved content)";
}

/**
 * One prompt composer for every authorized delta shape: the fixed target, the
 * exact JSON shape, the hard rules, and the read-only current content.
 */
// Institutional content policy (CHED memo, user decision 2026-12-11): GAD
// and responsible AI use are required in every course, especially during
// orientation — unconditional by design, never keyword-evidence-gated
// (detection proved unreliable in both directions). The highlights are only
// possible when the generated prose actually carries the concepts. Generic,
// never course-specific, and citation-free by design (a reference is only
// written from catalog results elsewhere).
// Canonical mandated clause texts: the outcomes chunk must copy these
// verbatim (generation/generate-chunked.js validates the declaration
// against them) — model-invented paraphrases do not satisfy the mandate.
const MANDATED_CLAUSES = {
  gad: "ethical, inclusive and gender-responsive practice",
  ai: "responsible use of artificial intelligence in this field",
};
const CONTENT_ANNOTATION_POLICY = [
  "The orientation week (Week 1) of the learning plan opens with \"Introduction to Gender and Development (GAD), Gender Equality, Diversity, and Inclusion (GEDI), and responsible AI use in <the course's field>\".",
  `Only when a selected program outcome covers ethics, professional responsibility, societal impact or inclusivity, give the single course outcome and single course indicator serving that program outcome an explicit inclusivity or gender-responsive clause (${MANDATED_CLAUSES.gad}) and a responsible-AI-use clause (${MANDATED_CLAUSES.ai}). In that case this single mandated sentence in one course outcome and one course indicator is institutional boilerplate carried verbatim and the ONE allowed exception to rules 4 and 5: it is required precisely because a course's own topics may not carry the dimension, so it must not be treated as a claim that the topic supports it. Carry it in the course outcome whose own subject is closest to it (prefer a data ethics/integrity, professional practice, teamwork, capstone or practicum outcome; not a generic integration/consolidation outcome), with the dimension as the requirement rather than a trailing participle — bad: "Integrate statistical results into the user environment effectively, observing ${MANDATED_CLAUSES.gad} and ${MANDATED_CLAUSES.ai}."; good: "Apply ${MANDATED_CLAUSES.gad} and ${MANDATED_CLAUSES.ai} when reporting statistics about people." When no selected program outcome covers those topics, add neither clause and keep every course outcome aligned to the selected program outcomes.`,
  `Institutional dimension prose is seeded in the orientation week row and, when a selected program outcome covers those topics, in the one mandated course-outcome and course-indicator clause, and may also appear where a cell's own content genuinely carries it — activity weeks, derived alignment rows quoting the mandated clause, and institutional citations. A cell that restates the mandated clause — for example a learning-plan desired-learning-outcomes cell — must copy both canonical texts verbatim ("${MANDATED_CLAUSES.gad}" and "${MANDATED_CLAUSES.ai}"), never a shortened or reworded variant; a cell that cannot carry the full clause carries no clause at all.`,
  "Across the term, carry each dimension only where the week's content genuinely supports it, and never add a dimension to a topic to justify an outcome (other than the single mandated course-outcome and course-indicator clause in rule 2); a week must not claim a dimension in its outcome that its topic does not support. Name the week's actual topic and the actual dimension practice — bad: \"Describe how task allocation can accommodate diverse team capacities.\"; good: \"In a week whose topic is teamwork, apply gender-responsive task allocation criteria when assigning roles in the team project.\"",
  "An integration, review or consolidation week (for example \"Integration of Weeks 11-17\") restates and consolidates only; it never introduces a new dimension sentence. Weeks that host an actual activity — teamwork, ethics, capstone, practicum — may carry a dimension when the sentence names that week's real topic.",
  "When references are generated, include one or two institutional gender/GAD citations that the catalog actually returned; never invent a citation.",
];

function buildDeltaPrompt({
  heading,
  outputShape,
  loop = null,
  fieldNames = null,
  hardRules = [],
  authorizationSummary,
  instruction = "",
  existingValue = null,
  course = {},
  constraints = {},
  contentPolicy = [],
}) {
  const guide = fieldNames ? fieldGuideOf(loop, fieldNames) : "";
  const parts = [
    heading,
    "",
    "OUTPUT JSON SHAPE (this object and nothing else):",
    outputShape,
  ];
  if (guide) {
    parts.push("", "TEMPLATE FIELDS:", guide);
  }
  parts.push("", "HARD RULES:", ...[...hardRules, ...contentPolicy].map((rule, i) => `${i + 1}. ${rule}`));
  parts.push(
    "",
    "AUTHORIZED TARGET (fixed before generation — it cannot change):",
    authorizationSummary,
    "",
    "INSTRUCTOR INSTRUCTION:",
    String(instruction ?? "").trim() || "(none)",
    "",
    "CURRENT CONTENT — read-only context, never re-emit outside the authorized target:",
    readOnlyValueOf(existingValue),
    "",
    `CANONICAL COURSE CONTEXT (from the course record):\n${courseContextOf(course)}`,
    "",
    "INSTITUTIONAL CONSTRAINTS:",
    ...constraintLinesOf(constraints),
  );
  return parts.join("\n");
}

function buildAppendPrompt({
  targetSection,
  loop,
  minimumAdditions = 1,
  instruction = "",
  existingRows = [],
  course = {},
  constraints = {},
  authorizationSummary = null,
}) {
  const fieldNames = appendFieldNames(loop);
  const floor = Math.max(1, Number(minimumAdditions) || 1);
  return buildDeltaPrompt({
    heading: `TASK: APPEND ONLY — add new rows to the "${targetSection}" section.`,
    outputShape: `{"newRows":[{\n${shapeLinesOf(fieldNames)}\n  }]}`,
    loop,
    fieldNames,
    hardRules: [
      `Emit ONLY the new rows — at least ${floor} of them.`,
      "Never return the existing rows, a rewritten copy of them, the whole section, or any other key.",
      "Do not pad with filler rows and do not truncate the request: exactly the rows you can write truthfully, at or above the stated minimum.",
      "Every field must be present, non-empty, and free of HTML markup.",
      "Additional keys, blank cells, or echoed existing content make the whole answer invalid.",
    ],
    authorizationSummary:
      authorizationSummary ??
      `add new rows to "${targetSection}" only; every existing row stays byte-identical`,
    contentPolicy: [
      ...(["learning_plan", "course_outcomes", "program_outcomes"].includes(loop?.semantic?.role) ? CONTENT_ANNOTATION_POLICY : []),
      ...(loop?.semantic?.role === "course_outcomes"
        ? [`If a new row states an institutional dimension requirement, copy both canonical clause texts verbatim ("${MANDATED_CLAUSES.gad}" and "${MANDATED_CLAUSES.ai}") — never a shortened, reworded or punctuation-varied variant. The mandated clauses live in exactly one course outcome and one course indicator, so carry them in an appended row only when that row's own subject requires it.`]
        : []),
    ],
    instruction,
    existingValue: existingRows,
    course,
    constraints,
  });
}

/** APPEND onto a text section: only the new block, never the current text. */
function buildAppendTextPrompt({
  targetSection,
  instruction = "",
  existingText = "",
  course = {},
  constraints = {},
  authorizationSummary = null,
}) {
  return buildDeltaPrompt({
    heading: `TASK: APPEND ONLY — add one new block to the end of the "${targetSection}" section.`,
    outputShape: '{"newText":"..."}',
    hardRules: [
      'Return the new text in "newText" only. Never repeat the existing text.',
      "The new block must stand on its own and must not restate or contradict the current content.",
      "Write plain text or simple sentences; no HTML markup.",
    ],
    authorizationSummary:
      authorizationSummary ??
      `append new content to the end of "${targetSection}"; the existing text stays verbatim`,
    instruction,
    existingValue: existingText,
    course,
    constraints,
  });
}

/** REFINE of identified cells: the authorized columns of one identified row. */
function buildCellsPrompt({
  targetSection,
  rowIndex,
  fields = [],
  instruction = "",
  existingRow = null,
  course = {},
  constraints = {},
  authorizationSummary,
}) {
  const names = [...new Set(fields)];
  return buildDeltaPrompt({
    heading: `TASK: EDIT ONLY THE NAMED CELL(S) — row ${rowIndex + 1} of "${targetSection}", column(s) ${names.map((n) => `"${n}"`).join(", ")}.`,
    outputShape: `{"patch":{\n${names.map((n) => `    "${n}": "..."`).join(",\n")}\n  }}`,
    hardRules: [
      `Return exactly ${names.length} key(s) inside "patch": ${names.map((n) => `"${n}"`).join(", ")}. No other key is valid.`,
      "Rewrite the wording only. Keep every fact, number, code and week that the current cell already states.",
      "Never return the whole row, the whole section, or any other row.",
      "Blank replacements make the whole answer invalid.",
    ],
    authorizationSummary,
    instruction,
    existingValue: existingRow,
    course,
    constraints,
  });
}

/** REFINE of an authorized text range: the replacement text only. */
function buildTextRangePrompt({
  targetSection,
  findText,
  instruction = "",
  existingText = "",
  course = {},
  constraints = {},
  authorizationSummary,
}) {
  return buildDeltaPrompt({
    heading: `TASK: REWRITE ONE PHRASE — the phrase ${JSON.stringify(findText)} in "${targetSection}".`,
    outputShape: '{"newText":"..."}',
    hardRules: [
      'Return ONLY the replacement wording for that phrase in "newText".',
      "Do not restate the surrounding text, the whole section, or the phrase itself.",
      "Keep the same grammatical role and every fact already stated; wording may change, substance may not.",
    ],
    authorizationSummary,
    instruction,
    existingValue: existingText,
    course,
    constraints,
  });
}

/** REPLACE of one identified row: a full replacement row. */
function buildReplaceRowPrompt({
  targetSection,
  rowIndex,
  loop,
  instruction = "",
  existingRow = null,
  course = {},
  constraints = {},
  authorizationSummary,
}) {
  // edit-scope always lists every editable column in authorization.fields, so
  // that set cannot express "may edit citations". References is unconditionally
  // server-owned here; the merger keeps the saved value byte-for-byte.
  const fieldNames = regenerateFieldNames(loop);
  // readOnlyValueOf renders arrays and strings only, so hand it a one-row array.
  // Limit the row to the same fields as the output shape: references and row
  // metadata (_rowId, diagnostics, ...) must never reach the model.
  const contextRow = existingRow && typeof existingRow === "object" && !Array.isArray(existingRow)
    ? Object.fromEntries(
        fieldNames
          .filter(name => existingRow[name] !== undefined)
          .map(name => [name, existingRow[name]]),
      )
    : null;
  const usableContext = contextRow && Object.keys(contextRow).length > 0 ? [contextRow] : null;
  return buildDeltaPrompt({
    heading: `TASK: REPLACE ONE ROW — row ${rowIndex + 1} of "${targetSection}".`,
    outputShape: `{"row":{\n${shapeLinesOf(fieldNames)}\n  }}`,
    hardRules: [
      "Return the complete replacement row and nothing else.",
      "Every field in the shape above must be present, non-empty, and free of HTML markup.",
      "No other row may be added, removed or mentioned.",
      `Field meanings (names are opaque storage keys): ${JSON.stringify((loop.fields ?? []).filter(field => fieldNames.includes(field.name)).map(field => ({ name: field.name, label: field.label, role: field.semantic?.role ?? "generic" })))}`,
      "Map replacement values using these confirmed field meanings and the existing row. A row's position is not its week; never put a week label in an outcome field or shift values between fields.",
      "Do not emit the references column — saved citations are owned by the server and are carried over to the replacement row.",
    ],
    authorizationSummary,
    instruction,
    existingValue: usableContext,
    course,
    constraints,
  });
}

/** REGENERATE of an authorized section: the new section content only. */
function buildSectionRewritePrompt({
  targetSection,
  loop = null,
  isText = false,
  instruction = "",
  existingValue = null,
  course = {},
  constraints = {},
  authorizationSummary,
}) {
  const fieldNames = loop ? regenerateFieldNames(loop) : [];
  return buildDeltaPrompt({
    heading: `TASK: REWRITE THE SECTION — regenerate the content of "${targetSection}" only.`,
    outputShape: isText ? '{"text":"..."}' : `{"rows":[{\n${shapeLinesOf(fieldNames)}\n  }]}`,
    loop,
    fieldNames: isText ? null : fieldNames,
    hardRules: [
      isText
        ? 'Return the new section text in "text" and nothing else.'
        : 'Return the complete new section rows in "rows" — every row the section should hold.',
      "No other section, heading or key may appear in the answer.",
      "Ground every row in the course context; do not invent institutional facts.",
      ...(isText ? [] : ["Do not emit the references column — saved citations are carried over to each row by the server."]),
    ],
    authorizationSummary,
    instruction,
    existingValue,
    course,
    constraints,
  });
}

/**
 * Feedback for one bounded repair attempt on a single group. The authorized
 * target is restated verbatim and the fence says what may not change: a repair
 * may fix the payload, never widen the authorization.
 */
function buildGroupRepairFeedback({ errors, authorizationSummary, minimumAdditions, unit = "row" }) {
  const floor = Math.max(1, Number(minimumAdditions) || 1);
  return [
    "",
    "",
    `PREVIOUS OUTPUT REJECTED — ${(errors ?? []).join(" ")}`,
    `AUTHORIZED TARGET (cannot change): ${authorizationSummary}`,
    `Still emit at least ${floor} new ${unit}(s) for that target only.`,
    "Do NOT add, remove, rename or re-target any section, row, column or text range to dodge the failure — that is a different instruction and must be requested separately.",
    "Do NOT include existing rows. Correct the rejected payload and answer again.",
  ].join("\n");
}

/**
 * Fence for an authorized non-APPEND run (REFINE / REPLACE / REGENERATE) whose
 * scope is fixed by the instructor's instruction, not by the model's output.
 */
function buildAuthorizationFence(authorizationSummary) {
  return [
    "",
    "",
    "AUTHORIZED SCOPE OF THIS EDIT (fixed before generation):",
    authorizationSummary,
    "Return every other row, cell and section byte-identical to the draft.",
    "Anything outside the authorized scope is rejected and the answer is discarded.",
  ].join("\n");
}

module.exports = {
  CONTENT_ANNOTATION_POLICY,
  MANDATED_CLAUSES,
  buildAppendDeltaSchema,
  buildAppendPrompt,
  buildAppendTextPrompt,
  buildDeltaPrompt,
  buildCellsDeltaSchema,
  buildCellsPrompt,
  buildTextRangePrompt,
  buildReplaceRowDeltaSchema,
  buildReplaceRowPrompt,
  buildRowsDeltaSchema,
  buildRubricCriterionDeltaSchema,
  buildRubricCriterionPrompt,
  buildRubricLevelDeltaSchema,
  buildRubricLevelPrompt,
  buildReferencesDeltaSchema,
  buildReferencesPrompt,
  buildSectionRewritePrompt,
  buildTextDeltaSchema,
  buildGroupRepairFeedback,
  buildAuthorizationFence,
  deltaFieldNames,
};
