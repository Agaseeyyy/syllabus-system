"use strict";

const { inspectRubric, inspectReferences } = require("./html-adapters");

const WORD_NUMBERS = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const SECTION_KEYWORD_MAP = [
  { canonical: "cqi_measures", aliases: ["continuous quality improvement measures", "continuous quality improvement", "cqi measures"] },
  {
    canonical: "learning_plan",
    aliases: [
      "learning plan",
      "learning_plan",
      "table_instruction",
      "course schedule",
      "weekly outline",
      "weekly plan",
      "schedule",
      "instructional plan",
      "plan rows",
    ],
  },
  {
    canonical: "course_outcomes",
    aliases: [
      "course outcome",
      "course outcomes",
      "course_outcomes",
      "intended learning outcomes",
      "ilo",
      "outcomes",
    ],
  },
  {
    canonical: "rubric",
    aliases: [
      "rubric",
      "rubrics",
      "criteria",
      "evaluation criteria",
      "grading rubric",
    ],
  },
  {
    canonical: "references",
    aliases: [
      "reference",
      "references",
      "textbook",
      "textbooks",
      "readings",
      "bibliography",
      "books",
    ],
  },
  {
    canonical: "grading_system",
    aliases: [
      "grading system",
      "grading_system",
      "grading",
      "assessment weights",
      "weights",
      "percentages",
    ],
  },
  {
    canonical: "course_policies",
    aliases: [
      "policy",
      "policies",
      "course policies",
      "course policy",
      "course notes",
      "notes",
      "attendance",
      "consultation",
    ],
  },
];

function parseQuantity(instruction) {
  if (!instruction) return undefined;
  const text = instruction.toLowerCase();

  // "at least 3 more", "at least three more", "at least 3"
  const atLeastMatch = text.match(/at least\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)/i);
  if (atLeastMatch) {
    const raw = atLeastMatch[1].toLowerCase();
    return WORD_NUMBERS[raw] ?? parseInt(raw, 10);
  }

  // "3 more rows", "3 new rows", "add 3 rows"
  const moreMatch = text.match(/(?:add|insert|append)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:more|new|additional)?/i);
  if (moreMatch) {
    const raw = moreMatch[1].toLowerCase();
    return WORD_NUMBERS[raw] ?? parseInt(raw, 10);
  }

  const genericMatch = text.match(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:more|new|additional)\s+(?:rows|items|activities|criteria|references)/i);
  if (genericMatch) {
    const raw = genericMatch[1].toLowerCase();
    return WORD_NUMBERS[raw] ?? parseInt(raw, 10);
  }

  return undefined;
}

function detectNamedSection(instruction, structure, selectedTarget) {
  if (!instruction) return null;
  const lower = instruction.toLowerCase().split(/\b(?:preserve|do not change|do not modify|keep unchanged)\b/)[0];
  const namedEntry = structureEntries(structure).find((entry) => {
    const name = String(entry.label || entry.name || "").replace(/[_-]+/g, " ").toLowerCase();
    return name && lower.replace(/[_-]+/g, " ").includes(name);
  });
  if (namedEntry) return namedEntry.name;
  for (const entry of SECTION_KEYWORD_MAP) {
    for (const alias of entry.aliases) {
      // Look for whole-word or boundary match
      const regex = new RegExp(`\\b${alias}\\b`, "i");
      if (regex.test(lower)) {
        const mapped = sectionsWithRole(structure, entry.canonical);
        const selected = normalizeSectionTarget(selectedTarget, structure);
        if (mapped.includes(selected)) return selected;
        return mapped.length === 1 ? mapped[0] : entry.canonical;
      }
    }
  }
  return null;
}

function normalizeSectionTarget(target, structure) {
  if (!target) return null;
  const normalized = String(target).toLowerCase().trim();
  const exact = structureEntries(structure).find(entry => entry.name === target || entry.semantic?.id === target);
  if (exact) return exact.name;
  for (const entry of SECTION_KEYWORD_MAP) {
    if (entry.canonical === normalized || entry.aliases.includes(normalized)) {
      if (structure) {
        const mapped = structureEntries(structure).filter(candidate => candidate.semantic?.confirmed && candidate.semantic.role === entry.canonical);
        if (mapped.length === 1) return mapped[0].name;
        return entry.canonical;
      }
      return entry.canonical;
    }
  }
  return target;
}

// A template section has two identities: the instructor's own key ("co",
// "table_instruction") and the canonical ROLE the section actually plays.
// Consumers that compare against role names as if they were keys silently
// stop matching on every template that does not use the literal name, so
// role and key are resolved through separate, explicit steps.
function structureEntries(structure) {
  return [...(structure?.loops ?? []), ...(structure?.variables ?? [])];
}

function roleOfEntry(entry) {
  return entry?.semantic?.confirmed ? entry.semantic.role : null;
}

// The structure entry a section target refers to, by resolved key first and
// then by exact name or stable ID.
function findStructureEntry(structure, target) {
  if (!structure || !target) return null;
  const lower = String(target).trim().toLowerCase();
  const resolved = String(normalizeSectionTarget(target, structure) ?? "").toLowerCase();
  const entries = structureEntries(structure);
  return (
    entries.find((e) => String(e?.name ?? "").toLowerCase() === resolved) ??
    entries.find(
      (e) =>
        String(e?.name ?? "").toLowerCase() === lower ||
        e.semantic?.id === target,
    ) ??
    null
  );
}

// Canonical role of a section, accepting either the template key or a
// canonical/alias name.
function sectionRoleOf(section, structure) {
  const target = typeof section === "string" ? section : section?.name;
  if (!target) return null;
  const entry = findStructureEntry(structure, target);
  return roleOfEntry(entry);
}

// ACTUAL template keys playing a given role — what dependency hashing needs.
function sectionsWithRole(structure, role) {
  const names = new Set();
  for (const entry of structureEntries(structure)) {
    if (entry?.name && roleOfEntry(entry) === role) names.add(entry.name);
  }
  return [...names];
}

function targetExistsInStructure(target, structure) {
  if (!structure) return true;
  return Boolean(findStructureEntry(structure, target));
}

function isSectionCompatible(secA, secB, structure = null) {
  if (!secA || !secB) return true;
  // Two different surface names for the same template section are the same
  // target: a loop named "table_instruction" IS the learning plan.
  if (structure) {
    const resolvedA = normalizeSectionTarget(secA, structure);
    const resolvedB = normalizeSectionTarget(secB, structure);
    if (resolvedA && resolvedB && resolvedA === resolvedB) return true;
  }
  const a = secA.toLowerCase().replace(/[-_]/g, " ");
  const b = secB.toLowerCase().replace(/[-_]/g, " ");
  if (a === b) return true;
  for (const entry of SECTION_KEYWORD_MAP) {
    const terms = [entry.canonical, ...entry.aliases].map((t) => String(t).replace(/[-_]/g, " "));
    const hasA = terms.some((t) => t === a || a.includes(t));
    const hasB = terms.some((t) => t === b || b.includes(t));
    if (hasA && hasB) return true;
  }
  return false;
}

// Negated verbs never grant destructive authorization: "Do not remove X"
// must not classify as DELETE. A verb only counts when its clause (the text
// back to the last sentence boundary) carries no negation cue.
const NEGATION_RE = /(?:\bnot\b|\bno\b|\bnever\b|\bwithout\b|\bavoid\b|n't\b|\bcannot\b|\bcan't\b|\bneither\b|\bnor\b)/i;

function isNegatedClauseBefore(text, index) {
  const window = text.slice(Math.max(0, index - 40), index);
  const boundary = Math.max(
    window.lastIndexOf("."),
    window.lastIndexOf("!"),
    window.lastIndexOf("?"),
    window.lastIndexOf(";"),
  );
  const clause = window.slice(boundary + 1);
  return NEGATION_RE.test(clause);
}

function hasAffirmativeMatch(text, pattern) {
  const re = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
  let match;
  while ((match = re.exec(text)) !== null) {
    if (!isNegatedClauseBefore(text, match.index)) return true;
  }
  return false;
}

const OPERATION_PATTERNS = [
  { operation: "APPEND", pattern: /\b(?:add|append|insert|more|additional|extend)\b/i },
  { operation: "DELETE", pattern: /\b(?:delete|remove|drop|omit)\b/i },
  { operation: "REPLACE", pattern: /\b(?:replace|swap|substitute)\b/i },
  { operation: "REGENERATE", pattern: /\b(?:regenerate|re-create|redo|rewrite\s+(?:entire|whole))\b/i },
  { operation: "REFINE", pattern: /\b(?:refine|reword|clarify|rephrase|improve|update\s+wording|change\s+wording)\b/i },
];

// ---------------------------------------------------------------------------
// Instruction-derived authorization
//
// What may change is decided from the instructor's words BEFORE the model runs.
// The model then fills that scope; it can never be the source of its own
// authorization — a proposal whose target cells were read back out of the
// model's output would approve whatever the model happened to rewrite.
// ---------------------------------------------------------------------------

const AUTH_STOPWORDS = new Set(
  ("add append insert include also more another new old existing current row rows line lines column columns " +
    "cell cells item items entry entries the a an of to for in on with about into onto please make makes set " +
    "put update updated change changed changes modify modified refine reword rewrite wording text phrase term " +
    "do not dont no never remove removed deleting delete drop that this these those it its is are was be and or " +
    "at least one two three four five six seven eight nine ten first second third fourth fifth sixth last " +
    "week weeks day days learning plan outcome outcomes rubric reference references schedule outline").split(" "),
);

const ORDINAL_WORDS = {
  first: 0, second: 1, third: 2, fourth: 3, fifth: 4, sixth: 5, seventh: 6,
  eighth: 7, ninth: 8, tenth: 9, eleventh: 10, twelfth: 12,
};

function normalizeSpace(value) {
  return String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

function quotedPhrases(instruction) {
  const found = [];
  const pattern = /["“']([^"“']{2,120})["“']/g;
  let match;
  while ((match = pattern.exec(instruction)) !== null) {
    const phrase = match[1].trim();
    if (phrase) found.push(phrase);
  }
  return found;
}

// Explicit row addresses: "row 3", "the 3rd row", "the third row", "the last row".
function ordinalRowIndices(instruction, rowCount) {
  const indices = [];
  const numericPattern = /\b(?:row|line)\s*(?:no\.?|number|#)?\s*(\d{1,2})\b/gi;
  let match;
  while ((match = numericPattern.exec(instruction)) !== null) {
    const n = Number(match[1]);
    if (Number.isInteger(n) && n >= 1 && n <= rowCount) indices.push(n - 1);
  }
  const wordPattern = /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\s+(?:row|line|entry|item)\b/gi;
  while ((match = wordPattern.exec(instruction)) !== null) {
    const index = ORDINAL_WORDS[match[1].toLowerCase()];
    if (typeof index === "number" && index < rowCount) indices.push(index);
  }
  if (/\b(?:the\s+)?last\s+(?:row|line|entry|item)\b/i.test(instruction) && rowCount > 0) {
    indices.push(rowCount - 1);
  }
  return [...new Set(indices)];
}

function rowFieldTexts(row) {
  if (!row || typeof row !== "object") return [];
  return Object.values(row).filter((v) => typeof v === "string" && v.trim() !== "");
}

// Match rows by literal evidence in the instruction: a quoted phrase, a code
// (CO2, PO4, R1), a week number, or a distinctive word that survives in exactly
// one row. Ambiguous or missing evidence never guesses a row.
function findRowIndices(instruction, rows) {
  const normalizedInstruction = normalizeSpace(instruction).split(/\b(?:preserve|do not change|do not modify)\b/)[0];
  const matches = new Set();

  const addressedWeeks = [...normalizedInstruction.matchAll(/\bweeks?\s*(\d{1,2})\b/g)].map((match) => Number(match[1]));
  if (addressedWeeks.length) {
    return rows.flatMap((row, index) => {
      const spans = rowFieldTexts(row).flatMap((text) => [...text.matchAll(/\bweeks?\s*(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/gi)]);
      return spans.some((span) => addressedWeeks.some((week) => week >= Number(span[1]) && week <= Number(span[2] ?? span[1]))) ? [index] : [];
    });
  }

  for (const phrase of quotedPhrases(instruction)) {
    const needle = normalizeSpace(phrase);
    rows.forEach((row, index) => {
      if (rowFieldTexts(row).some((text) => normalizeSpace(text).includes(needle))) matches.add(index);
    });
  }

  const codePattern = /\b([a-z]{1,4})\s?(\d{1,3})\b/gi;
  let codeMatch;
  while ((codeMatch = codePattern.exec(normalizedInstruction)) !== null) {
    const letters = codeMatch[1].toLowerCase();
    const number = codeMatch[2];
    rows.forEach((row, index) => {
      for (const text of rowFieldTexts(row)) {
        // Exact label+number, not a prefix: "Week 1" must not address the row
        // that says "Week 18".
        const lead = /^([a-z]+)(\d{1,3})/.exec(normalizeSpace(text).replace(/\s+/g, ""));
        if (lead && lead[1] === letters && lead[2] === number) matches.add(index);
      }
    });
  }

  const weekPattern = /\bweeks?\s*(\d{1,2})\b/gi;
  let weekMatch;
  while ((weekMatch = weekPattern.exec(normalizedInstruction)) !== null) {
    const week = Number(weekMatch[1]);
    rows.forEach((row, index) => {
      const text = rowFieldTexts(row).join(" ");
      const inRange = /\bweeks?\s*(\d{1,2})\s*[-–]\s*(\d{1,2})\b/i.exec(text);
      if (inRange) {
        if (week >= Number(inRange[1]) && week <= Number(inRange[2])) matches.add(index);
        return;
      }
      const single = /\bweeks?\s*(\d{1,2})\b/i.exec(text);
      if (single && Number(single[1]) === week) matches.add(index);
    });
  }

  if (matches.size === 0) {
    // Distinctive-word evidence: a word the instructor used that survives in
    // exactly one row. Only consulted when no stronger evidence matched.
    const tokens = normalizedInstruction
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(" ")
      .filter((token) => token.length >= 4 && !AUTH_STOPWORDS.has(token));
    for (const token of tokens) {
      const hitRows = rows
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => rowFieldTexts(row).some((text) => normalizeSpace(text).includes(token)))
        .map(({ index }) => index);
      if (hitRows.length === 1) matches.add(hitRows[0]);
    }
  }

  const ordinals = ordinalRowIndices(normalizedInstruction, rows.length);
  for (const index of ordinals) matches.add(index);

  return [...matches].sort((a, b) => a - b);
}

// Editable field names actually present in the loop, filtered to those the
// instructor named (singular or plural). Never inferred from model output.
// A name followed by a number ("Week 3") is a row address, not a column
// request — the same word plays both roles in learning plans.
const COLUMN_ROLE_ALIASES = {
  week_range: ["week", "duration", "timeframe", "contact hours"],
  learning_content: ["topic", "content", "content area"],
  learning_outcome: ["outcome", "learning objective"],
  course_outcome: ["outcome", "description", "statement"],
  learning_activity: ["activity", "activities", "teaching activities"],
  assessment: ["assessment", "assessment tasks"],
  resources: ["resources", "materials"],
  references: ["references"],
  grading_description: ["description", "grade source"],
  grading_criteria: ["criteria", "description"],
  requirement_tasks: ["task", "deliverables"],
};

function findFieldNames(instruction, fields) {
  const normalizedInstruction = normalizeSpace(instruction)
    .split(/\b(?:preserve|do not change|do not modify|keep unchanged)\b/)[0]
    .replace(/[_-]+/g, " ");
  const named = [];
  for (const field of fields ?? []) {
    const name = typeof field === "string" ? field : field?.name;
    if (!name || name === "row_type" || name === "rowType") continue;
    const labels = [name, typeof field === "object" ? field.label : null,
      ...(field?.semantic?.confirmed ? COLUMN_ROLE_ALIASES[field.semantic.role] ?? [] : [])];
    if (labels.filter(Boolean).some(label => {
      const base = normalizeSpace(label).replace(/[_-]/g, " ");
      const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}(?:s)?\\b(?!\\s*\\d)`, "i").test(normalizedInstruction);
    })) named.push(name);
  }
  return [...new Set(named)];
}

function editableFieldNamesFor(structure, targetSection) {
  const loop = (structure?.loops ?? []).find(
    (l) => String(l?.name ?? "") === String(targetSection) || String(l?.binding ?? "") === String(targetSection),
  );
  if (!loop) return [];
  return [
    ...new Set(
      (loop.fields ?? [])
        .filter((f) => f && !f.locked && f.valueSource !== "program" && f.valueSource !== "template")
        .map((f) => (typeof f === "string" ? f : f?.name))
        .filter((name) => name && name !== "row_type" && name !== "rowType"),
    ),
  ];
}

function describeAuthorization(authorization) {
  if (!authorization) return "no authorized target";
  const section = `"${authorization.targetSection}"`;
  switch (authorization.mode) {
    case "append_rows":
      return `add new rows to ${section} only; every existing row stays byte-identical${authorization.careWeeks && authorization.careWeeks.length > 0 ? `; CARE week(s) ${authorization.careWeeks.join(", ")} carry no instructional activity` : ""}`;
    case "append_text":
      return `append new content to the end of ${section}; the existing text stays verbatim`;
    case "append_rubric_criterion":
      return `add at least ${authorization.minimumAdditions ?? 1} new ${authorization.levelNames.length > 1 ? "criterion rows" : "criterion row"} to the rubric table in ${section}, one descriptor per existing level (${authorization.levelNames.map((n) => `"${n}"`).join(", ")}); every existing row, header and surrounding text stays byte-identical`;
    case "append_rubric_level":
      return `add at least ${authorization.minimumAdditions ?? 1} new level column(s) to the rubric table in ${section}, one descriptor per existing criterion (${authorization.criterionNames.map((n) => `"${n}"`).join(", ")}); every existing cell stays byte-identical`;
    case "append_references":
      return `append at least ${authorization.minimumAdditions ?? 1} new citation entries to the reference list in ${section}; existing entries and every other list stay byte-identical`;
    case "cells":
      return `only ${authorization.cells.map((cell) => `${section} row ${cell.split(":")[0]} column "${cell.split(":")[1]}"`).join(", ")}; every other row, cell and section stays byte-identical`;
    case "replace_row":
      return `only ${section} row ${authorization.rowIndex} (columns ${authorization.fields.join(", ")}); all other rows stay byte-identical`;
    case "delete_row":
      return `remove exactly row ${authorization.rowIndex} of ${section}; nothing else may change`;
    case "text_range":
      return `only the first occurrence of ${JSON.stringify(authorization.findText)} in ${section}; all other text stays byte-identical`;
    case "html_text_ranges":
      return `only ${authorization.ranges.map(range => `${range.nodeId}: ${JSON.stringify(range.findText)}`).join("; ")} in ${section}; all surrounding text and markup stay byte-identical`;
    case "html_append_criteria":
    case "html_append_levels":
      return `add ${authorization.minimumAdditions} ${authorization.mode === "html_append_criteria" ? "criterion rows" : "rating columns"} to table ${authorization.tableIndex} in ${section}; preserve all existing descriptors and other tables`;
    case "section_rows":
    case "section_text":
      return `the whole ${section} section may be rewritten; every other section stays byte-identical`;
    default:
      return `the ${authorization.mode ?? "requested"} change in ${section}`;
  }
}

/**
 * A richtext section is not one thing: a rubric is a table of criteria and
 * level columns, references is a list of entries, notes is prose. The
 * instruction names which of those the instructor wants added, and the
 * section's actual markup decides whether it can be honoured. An append that
 * cannot address the real structure clarifies — it never falls back to a
 * paragraph and reports semantic success.
 */
function richtextAppendAuthorization({
  instruction,
  targetSection,
  base,
  structure,
  minimumAdditions,
}) {
  const text = normalizeSpace(instruction).split(/\b(?:with|preserve|do not change)\b/)[0];
  const role = sectionRoleOf(targetSection, structure);
  const wantsCriterion = /\bcriteri(?:on|a)\b/i.test(text);
  const wantsLevel = /\b(level|band)\b/i.test(text);
  const wantsReferences =
    role === "references" ||
    (!role && /\b(references?|citations?|textbooks?|bibliograph\w*|readings?)\b/i.test(text));

  if (wantsReferences) {
    const shape = inspectReferences(base);
    if (!shape.supported) {
      return {
        clarification: `References cannot be added to "${targetSection}": ${shape.reason}`,
      };
    }
    return {
      authorization: {
        mode: "append_references",
        targetSection,
        minimumAdditions: minimumAdditions ?? 1,
        existingEntries: shape.items,
      },
    };
  }

  if (role === "rubric" || wantsCriterion || wantsLevel) {
    const shape = inspectRubric(base);
    if (!shape.supported) {
      return {
        clarification: `The rubric in "${targetSection}" cannot receive that change: ${shape.reason}`,
      };
    }
    if (wantsCriterion && wantsLevel) {
      return {
        clarification:
          `This instruction adds both a criterion (a row under "${shape.criteriaHeader}") and a level (a column). ` +
          "Please ask for one at a time so the rubric stays aligned.",
      };
    }
    const count = Number.isInteger(minimumAdditions) && minimumAdditions > 0 ? minimumAdditions : 1;
    if (wantsLevel) {
      return {
        authorization: {
          mode: "append_rubric_level",
          targetSection,
          criterionNames: shape.criterionNames,
          minimumAdditions: count,
        },
      };
    }
    if (wantsCriterion) {
      return {
        authorization: {
          mode: "append_rubric_criterion",
          targetSection,
          criteriaHeader: shape.criteriaHeader,
          levelNames: shape.levelNames,
          minimumAdditions: count,
        },
      };
    }
    return {
      clarification:
        `Which part of the rubric in "${targetSection}" should be added: a criterion (a new row under ` +
        `"${shape.criteriaHeader}") or a level (a new column beside ${shape.levelNames.map((n) => `"${n}"`).join(", ")})?`,
    };
  }

  return { authorization: { mode: "append_text", targetSection } };
}

/**
 * Decide, from the instruction alone, what the model is allowed to change.
 * Returns `{ authorization }` or `{ clarification }` when the target is not
 * pinned down — clarification is the answer, never "whatever the model edits".
 */
function deriveAuthorization({
  instruction,
  operation,
  targetSection,
  currentContents,
  structure,
  minimumAdditions,
}) {
  const base = currentContents?.[targetSection];
  const isArrayTarget = Array.isArray(base);
  const isStringTarget = typeof base === "string" && base.trim() !== "";
  if (!isArrayTarget && !isStringTarget) {
    return { authorization: null };
  }

  const fields = editableFieldNamesFor(structure, targetSection);
  const summary = (text) => ({ clarification: text });

  if (isStringTarget) {
    if (sectionRoleOf(targetSection, structure) === "rubric") {
      return { authorization: { mode: "semantic_richtext", targetSection } };
    }
    if (operation === "APPEND") {
      return richtextAppendAuthorization({
        instruction,
        targetSection,
        base,
        structure,
        minimumAdditions,
      });
    }
    if (operation === "REGENERATE" || operation === "REPLACE") {
      return { authorization: { mode: "section_text", targetSection } };
    }
    // REFINE of a text section needs the exact phrase the instructor pointed at.
    const changeTo = /\b(?:change|replace|correct|update|rename)\s+["“']([^"“']{2,160})["“']\s+(?:to|into|with)\s+["“']([^"“']{0,160})["“']/i.exec(instruction);
    const quoted = quotedPhrases(instruction);
    if (changeTo) {
      return { authorization: { mode: "text_range", targetSection, findText: changeTo[1], replaceText: changeTo[2] } };
    }
    const plainChange = /\bchange\s+only\s+([^\s]+)\s+to\s+([^\s.,;]+)/i.exec(instruction)
      ?? /\bchange\s+([^\s]+)\s+to\s+([^\s.,;]+)/i.exec(instruction);
    if (plainChange && base.split(plainChange[1]).length === 2) {
      return { authorization: { mode: "text_range", targetSection, findText: plainChange[1], replaceText: plainChange[2] } };
    }
    const insideBase = quoted.find((phrase) => base.includes(phrase));
    if (insideBase) {
      return { authorization: { mode: "text_range", targetSection, findText: insideBase } };
    }
    return summary(
      `Which text in "${targetSection}" should be refined? Quote the exact phrase to change (for example: change "Friday" to "Monday"); the current wording alone does not authorize a rewrite.`,
    );
  }

  // Array targets.
  if (operation === "APPEND") {
    return { authorization: { mode: "append_rows", targetSection } };
  }
  if (operation === "REGENERATE") {
    return { authorization: { mode: "section_rows", targetSection } };
  }

  const rowIndices = findRowIndices(instruction, base);
  if (rowIndices.length === 0) {
    return summary(
      `Which row of "${targetSection}" should this change apply to? Name it (for example "Week 6", "CO2", "the third row" or the exact wording) — a ${operation} needs one identified row.`,
    );
  }
  if (rowIndices.length > 1) {
    return summary(
      `"${targetSection}" has ${rowIndices.length} rows matching this instruction (rows ${rowIndices.map((i) => i + 1).join(", ")}). Please identify the single row to ${operation === "DELETE" ? "remove" : "change"}.`,
    );
  }

  const [rowIndex] = rowIndices;
  if (operation === "DELETE") {
    return { authorization: { mode: "delete_row", targetSection, rowIndex } };
  }
  if (operation === "REPLACE") {
    if (fields.length === 0) {
      return summary(`"${targetSection}" exposes no editable columns for this template, so a row cannot be replaced.`);
    }
    return { authorization: { mode: "replace_row", targetSection, rowIndex, fields } };
  }

  // REFINE: only the named columns of the named row.
  const targetFields = (findStructureEntry(structure, targetSection)?.fields ?? []).filter(field => fields.includes(field.name));
  const namedFields = findFieldNames(instruction, targetFields.length ? targetFields : fields);
  if (namedFields.length === 0 && sectionRoleOf(targetSection, structure) === "course_outcomes") {
    const outcomeFields = (findStructureEntry(structure, targetSection)?.fields ?? []).filter((field) =>
      fields.includes(field.name) && field.semantic?.confirmed && ["course_outcome", "learning_outcome"].includes(field.semantic.role),
    );
    if (outcomeFields.length === 1) namedFields.push(outcomeFields[0].name);
  }
  if (namedFields.length === 0) {
    return summary(
      `Which column of row ${rowIndex + 1} in "${targetSection}" should be refined? Available columns: ${fields.map((f) => `"${f}"`).join(", ")}.`,
    );
  }
  if (namedFields.length > 1) {
    return summary(
      `This instruction names ${namedFields.map((f) => `"${f}"`).join(" and ")} in row ${rowIndex + 1}. Please refine one column at a time so the change stays reviewable.`,
    );
  }
  return {
    authorization: {
      mode: "cells",
      targetSection,
      rowIndex,
      cells: [`${rowIndex}:${namedFields[0]}`],
      fields: namedFields,
    },
  };
}

function resolveIntent({
  instruction,
  selectedTargetSection,
  includeKeys,
  currentContents = {},
  course = {},
  structure = null,
}) {
  const trimmed = (instruction ?? "").trim();
  const lower = trimmed.toLowerCase();

  // Check for foreign domain or course context conflict (CT03, CT04)
  const isComputingCourse = /computing|cs|computer|software|programming|algorithms/i.test(
    `${course?.courseCode ?? ""} ${course?.title ?? ""} ${course?.description ?? ""}`,
  );
  if (isComputingCourse) {
    const isNursingRequest = /\b(?:nursing|patient care|clinical rotation|vital signs|triage|hospital ward|pediatric nursing)\b/i.test(lower);
    if (isNursingRequest) {
      return {
        rejected: true,
        reason: "Instruction requests nursing clinical concepts on a computing course.",
        requiresClarification: false,
      };
    }
    const isForeignCourseContext = /\b(?:nurs\d+|med\d+|engg\d+)\b/i.test(lower);
    if (isForeignCourseContext) {
      return {
        rejected: true,
        reason: "Instruction specifies a foreign course code or curriculum.",
        requiresClarification: false,
      };
    }
  }

  const explicitSelectedSection =
    selectedTargetSection || (Array.isArray(includeKeys) && includeKeys.length === 1 ? includeKeys[0] : null);
  const selectedKey = normalizeSectionTarget(explicitSelectedSection, structure);
  if (trimmed && sectionRoleOf(selectedKey, structure) === "rubric" && typeof currentContents[selectedKey] === "string" && currentContents[selectedKey].trim()) {
    return {
      operation: "REFINE", targetSection: selectedKey, minimumAdditions: 1,
      isEmptySection: false, requiresClarification: false,
      authorization: { mode: "semantic_richtext", targetSection: selectedKey },
      authorizationSummary: `Resolve the requested text ranges within the selected section "${selectedKey}"; preserve all surrounding content and HTML.`,
    };
  }
  const explicitNamedSection = detectNamedSection(trimmed, structure, explicitSelectedSection);

  // Check contradiction: Selected section in UI contradicts explicit named section in instruction (CT02)
  if (
    explicitNamedSection &&
    explicitSelectedSection &&
    !isSectionCompatible(explicitNamedSection, explicitSelectedSection, structure)
  ) {
    return {
      requiresClarification: true,
      clarificationPrompt: `The selected target section is "${explicitSelectedSection}", but your instruction explicitly asks to update "${explicitNamedSection}". Please clarify which section should be updated.`,
      targetSection: explicitNamedSection,
      selectedTargetSection,
    };
  }

  const canonicalTarget =
    explicitNamedSection ||
    explicitSelectedSection ||
    (Array.isArray(includeKeys) && includeKeys.length > 0 ? includeKeys[0] : null);

  const normalizedTarget = normalizeSectionTarget(canonicalTarget, structure);
  if (sectionRoleOf(normalizedTarget, structure) === "grading_system" && /\b(?:percentage|percent|weight)\b/i.test(trimmed)) {
    return { rejected: true, requiresClarification: false, reason: "Grading weights come from the syllabus grading policies. An authorized Program Chair or administrator must update them in Settings." };
  }

  // Nothing resolved to a section: a selected key, a named section or the
  // focused section are the only authorizations. Never propose a target-less
  // update — the caller cannot apply one and the model would rewrite anything.
  if (!normalizedTarget && (trimmed || selectedTargetSection || Array.isArray(includeKeys))) {
    return {
      requiresClarification: true,
      clarificationPrompt:
        "Could not identify which section to update. Select the section in the editor or name it in the instruction.",
      targetSection: null,
      selectedTargetSection,
    };
  }

  // Determine operation from affirmative (non-negated) verb evidence only.
  const affirmativeOperations = OPERATION_PATTERNS.filter(({ pattern }) =>
    hasAffirmativeMatch(lower, pattern),
  ).map(({ operation }) => operation);

  // Parse requested additions quantity
  const minimumAdditions = parseQuantity(trimmed);
  const isAppend = affirmativeOperations.includes("APPEND");

  // Contradiction: adding rows while demanding the row count stay unchanged.
  if (isAppend && /\b(?:keep (?:the )?(?:same )?count|do not add any rows|unchanged row count|keep the total number of rows unchanged)\b/i.test(lower)) {
    return {
      requiresClarification: true,
      clarificationPrompt: "Instruction asks to add rows but also requests the row count remain unchanged. Please clarify if new rows should be added.",
    };
  }

  // Mixed independent operations require clarification; dependent mixed
  // operations must be submitted as one authorized atomic group upstream.
  if (affirmativeOperations.length > 1) {
    return {
      requiresClarification: true,
      clarificationPrompt: `Instruction requests multiple distinct operations (${affirmativeOperations.join(", ")}). Please clarify exactly which content should be added, modified, or removed.`,
      targetSection: normalizedTarget,
      selectedTargetSection,
    };
  }

  const operation = affirmativeOperations.length === 1
    ? affirmativeOperations[0]
    : "REFINE"; // default in-place edit if unspecified

  // Check if target is empty in currentContents (fresh fill vs update)
  const targetCurrentValue = currentContents?.[normalizedTarget];
  const isEmptySection =
    targetCurrentValue === undefined ||
    targetCurrentValue === null ||
    (Array.isArray(targetCurrentValue) && targetCurrentValue.length === 0) ||
    (typeof targetCurrentValue === "string" && targetCurrentValue.trim() === "");

  // A named target that resolves to nothing in the actual template (and to no
  // existing content) is unknown, not "empty" — clarify instead of silently
  // treating a populated draft as fresh generation.
  if (
    normalizedTarget &&
    structure &&
    !targetExistsInStructure(normalizedTarget, structure) &&
    isEmptySection &&
    !Object.prototype.hasOwnProperty.call(currentContents ?? {}, normalizedTarget)
  ) {
    return {
      requiresClarification: true,
      clarificationPrompt: `Could not find a "${normalizedTarget}" section in this template. Please select the section to update.`,
      targetSection: normalizedTarget,
      selectedTargetSection,
    };
  }

  // Update runs decide their authorized scope here, before any model call:
  // what the model eventually changes can never be the source of its own
  // authorization. An ambiguous target clarifies instead of authorizing.
  const authorization =
    trimmed && !isEmptySection
      ? deriveAuthorization({
          instruction: trimmed,
          operation,
          targetSection: normalizedTarget,
          currentContents,
          structure,
          minimumAdditions,
        })
      : { authorization: null };

  if (authorization.clarification) {
    return {
      requiresClarification: true,
      clarificationPrompt: authorization.clarification,
      operation,
      targetSection: normalizedTarget,
      minimumAdditions,
      isEmptySection,
      selectedTargetSection,
      authorization: null,
    };
  }

  return {
    operation,
    targetSection: normalizedTarget,
    minimumAdditions,
    isEmptySection,
    requiresClarification: false,
    clarificationPrompt: null,
    authorization: authorization.authorization ?? null,
    authorizationSummary: authorization.authorization
      ? describeAuthorization(authorization.authorization)
      : null,
  };
}

module.exports = {
  resolveIntent,
  parseQuantity,
  detectNamedSection,
  normalizeSectionTarget,
  targetExistsInStructure,
  sectionRoleOf,
  sectionsWithRole,
  roleOfEntry,
  findStructureEntry,
  hasAffirmativeMatch,
  deriveAuthorization,
  describeAuthorization,
  findRowIndices,
  findFieldNames,
};
