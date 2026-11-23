"use strict";

// Week-1 orientation guard (evidence-based, role-driven, no per-course data).
//
// The invariant is that Week 1 ALWAYS contains course orientation. A discipline
// or profession introduction is permitted only when the course description
// explicitly frames one ("overview of ...", "introduction to ...",
// "introductory knowledge ..."). When the description is generic or silent,
// or when a Week-1 topic duplicates later-week material, the row is reduced to
// orientation only. Nothing is hardcoded from any reference syllabus and no
// course name, code or fixed list appears here.
//
// The guard discovers the learning-plan loop by semantic role (binding as a
// fallback), the week column by the `week_range` role and the topic column by
// the `learning_content` role, so renaming labels cannot change behaviour.
// Only Week-1 rows of learning-plan loops and the two-column course-outline
// projection are touched; every other section is left byte-for-byte intact.

const { learningPlanColumnRoles } = require("../../templates");
const { weekSpanFrom } = require("./delta-validator");
const { buildScheduledBlocks, projectScheduledOutline } = require("./scheduled-blocks");

// Generic orientation scaffold — the invariant itself, not course content.
// It is used only when the generated row has no orientation to preserve, and
// is deliberately described in terms of template/course roles rather than any
// institution's reference DOCX.
const ORIENTATION_TITLE = "Course Orientation";
const ORIENTATION_BULLETS = [
  "Institutional vision, mission, goals and objectives (VMG/VMGO)",
  "Course overview and requirements",
  "Grading system and classroom policies",
];
const ORIENTATION_DLO =
  "Recognize the institutional vision, mission, goals and objectives and describe the course requirements, grading system and classroom policies.";

const ORIENTATION_MARKERS = [
  "orient", "vmgo", "vmg", "vision", "mission", "goal", "objective",
  "grading", "grade system", "classroom polic", "class polic", "course polic",
  "policies", "policy", "course overview", "overview of the course",
  "course requirement", "subject requirement", "syllabus", "student handbook",
  "gedi", "gender", "diversity", "inclusi", "consultation", "rationale",
];

// Only these phrasings count as the description EXPLICITLY naming an
// introductory topic. Generic scope statements such as "covers the
// fundamental concepts, methods, and tools of the subject" do not.
const INTRO_FRAMING =
  /\b(?:overview|introduction|intro|survey|foundations?|principles?|basics|history)\s+(?:of|to)\b|\bintroductory\s+(?:knowledge|course|topic|concepts?|material)\b|\bgive an intro/i;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "this", "that", "these", "those",
  "course", "courses", "students", "student", "will", "their", "its", "into",
  "using", "through", "about", "them", "they", "have", "has", "are", "was",
  "were", "not", "but", "also", "each", "other", "more", "than", "such",
  "focus", "sustain", "development", "goals", "quality", "education",
]);

function plainText(value) {
  return String(value ?? "")
    .replace(/<\/(?:p|div|li|ul|ol|h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#\d+;/g, " ")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

function oneLine(value) {
  return plainText(value).replace(/\s+/g, " ").trim();
}

function contentWords(text) {
  return new Set(
    oneLine(text)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length >= 4 && !STOPWORDS.has(word))
  );
}

function isOrientationText(text) {
  const line = oneLine(text).toLowerCase();
  return ORIENTATION_MARKERS.some((marker) => line.includes(marker));
}

function sharedWordCount(text, otherSet) {
  let count = 0;
  for (const word of contentWords(text)) if (otherSet.has(word)) count++;
  return count;
}

function descriptionNamesIntro(courseDescription) {
  return INTRO_FRAMING.test(oneLine(courseDescription));
}

function topicSupportedByDescription(topicText, courseDescription) {
  const descriptionWords = contentWords(courseDescription);
  return sharedWordCount(topicText, descriptionWords) >= 2;
}

function similarTopic(a, b) {
  const wordsA = contentWords(a);
  const wordsB = contentWords(b);
  if (!wordsA.size || !wordsB.size) return false;
  let shared = 0;
  for (const word of wordsA) if (wordsB.has(word)) shared++;
  const smaller = Math.min(wordsA.size, wordsB.size);
  return shared >= 2 && shared / smaller >= 0.6;
}

// Parse a rich-text topic cell while preserving everything that is not the
// title or the bullet list (notably the SDG footer paragraph, which is part of
// the source cell and must survive byte-for-byte).
const PLACEHOLDER = { sdg: "___W1_ORIENT_SDG___", title: "___W1_ORIENT_TITLE___", ul: "___W1_ORIENT_LIST___" };

function parseTopicCell(html) {
  const source = String(html ?? "");
  const sdgMatch = source.match(/<p\b[^>]*data-sdg-focus="true"[^>]*>[\s\S]*?<\/p>/i);
  const sdg = sdgMatch ? sdgMatch[0] : "";
  let body = sdg ? source.replace(sdg, PLACEHOLDER.sdg) : source;
  const titleMatch = body.match(/(<p\b[^>]*>\s*<strong>)([\s\S]*?)(<\/strong>\s*<\/p>)/i);
  const title = titleMatch
    ? { open: titleMatch[1], inner: titleMatch[2], close: titleMatch[3] }
    : null;
  if (titleMatch) body = body.replace(titleMatch[0], PLACEHOLDER.title);
  const ulMatch = body.match(/(<ul\b[^>]*>)([\s\S]*?)(<\/ul>)/i);
  const bullets = ulMatch
    ? Array.from(ulMatch[2].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)).map((match) => match[0])
    : [];
  if (ulMatch) body = body.replace(ulMatch[0], PLACEHOLDER.ul);
  const prefix = body.split(PLACEHOLDER.title)[0];
  const suffix = body.split(PLACEHOLDER.ul).pop().split(PLACEHOLDER.sdg).join("");
  return { source, sdg, title, bullets, prefix, suffix, hasList: Boolean(ulMatch) };
}

function buildTopicCell(parts, { titleInner, bullets }) {
  const titleBlock = parts.title
    ? `${parts.title.open}${titleInner}${parts.title.close}`
    : `<p><strong>${titleInner}</strong></p>`;
  const listBlock = parts.hasList || bullets.length
    ? `<ul>${bullets.join("")}</ul>`
    : "";
  return `${parts.prefix}${titleBlock}${listBlock}${parts.suffix}${parts.sdg}`;
}

function splitOutcomeLines(value) {
  const source = String(value ?? "");
  const ol = source.match(/<ol\b[^>]*>([\s\S]*?)<\/ol>/i);
  if (ol) {
    const items = Array.from(ol[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)).map((m) => m[1]);
    return { lines: items, rebuild: (lines) => `<ol>${lines.map((line) => `<li>${line}</li>`).join("")}</ol>` };
  }
  const paras = Array.from(source.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)).map((m) => m[1]);
  if (paras.length) {
    return { lines: paras, rebuild: (lines) => lines.map((line) => `<p>${line}</p>`).join("") };
  }
  const lines = source.split(/\n|<br\s*\/?>/i).map((line) => line.trim()).filter(Boolean);
  return { lines, rebuild: (kept) => kept.join("\n") };
}

function isBlankValue(value) {
  return oneLine(value).length === 0;
}

function findOutcomeField(loop) {
  const field = (loop?.fields ?? []).find((candidate) =>
    (candidate?.semantic?.confirmed && candidate.semantic.role === "learning_outcome") ||
    candidate?.binding === "learning_outcome");
  return field?.name ?? null;
}

function diagnosisForRow({ row, laterRow, topicField, courseDescription }) {
  const cell = String(row?.[topicField] ?? "");
  const parts = parseTopicCell(cell);
  const titleText = parts.title ? oneLine(parts.title.inner) : "";
  const titleIsOrientation = isOrientationText(titleText);
  const orientationBullets = parts.bullets.filter((bullet) => isOrientationText(bullet));
  const topicBullets = parts.bullets.filter((bullet) => !isOrientationText(bullet));
  const empty = isBlankValue(cell) || (parts.bullets.length === 0 && !titleText);
  const missingOrientation = !titleIsOrientation && orientationBullets.length === 0;
  const hasTopic = topicBullets.length > 0 || (titleIsOrientation && /and\b|\b(?:scope|fundamentals?|concepts?|history|principles?)\b/i.test(titleText));

  const introNamed = descriptionNamesIntro(courseDescription);
  // Explicit course evidence wins: a topic the description actually names is a
  // legitimate course introduction even when a later week elaborates it (the
  // reference ITA 315 Week 1 "overview of research" precedes Week 2 "research
  // processes"). Duplicate detection is therefore only a fallback for topics
  // the description does NOT name.
  const introSupported = introNamed && topicBullets.some((bullet) => topicSupportedByDescription(bullet, courseDescription));

  let duplicates = [];
  if (hasTopic && laterRow && !introSupported) {
    const laterParts = parseTopicCell(laterRow[topicField]);
    const laterTopics = [...laterParts.bullets, ...(laterParts.title ? [laterParts.title.inner] : [])]
      .filter((line) => !isOrientationText(line)).map(oneLine);
    duplicates = topicBullets.filter((bullet) => laterTopics.some((later) => similarTopic(bullet, later)));
  }

  const keepTopics = introSupported ? topicBullets : [];
  const needsRepair = empty || missingOrientation || (hasTopic && !introSupported);

  return {
    needsRepair, empty, missingOrientation, hasTopic, duplicates, introNamed,
    introSupported, keepTopics, orientationBullets, parts, titleIsOrientation,
  };
}

function repairRow({ row, topicField, outcomeField, diagnosis }) {
  const next = { ...row };
  const { parts, keepTopics, orientationBullets, empty } = diagnosis;
  let titleInner = parts.title ? parts.title.inner : "";
  let bullets;

  if (empty) {
    titleInner = ORIENTATION_TITLE;
    bullets = ORIENTATION_BULLETS.map((bullet) => `<li>${bullet}</li>`);
  } else {
    const orientationKept = orientationBullets.slice();
    if (orientationKept.length === 0) {
      orientationKept.unshift(...ORIENTATION_BULLETS.map((bullet) => `<li>${bullet}</li>`));
    }
    bullets = [...orientationKept, ...keepTopics];
    if (keepTopics.length === 0 && /orientation/i.test(oneLine(titleInner))) {
      titleInner = ORIENTATION_TITLE; // drop the invented "... and <topic>" title tail
    }
    if (!oneLine(titleInner)) titleInner = ORIENTATION_TITLE;
  }

  const rebuiltTopic = buildTopicCell(parts, { titleInner, bullets });
  const changed = rebuiltTopic !== String(row[topicField] ?? "");
  next[topicField] = rebuiltTopic;

  if (changed && outcomeField && Object.hasOwn(row, outcomeField)) {
    const original = String(row[outcomeField] ?? "");
    const outcome = splitOutcomeLines(original);
    const kept = outcome.lines.filter((line) => isOrientationText(line));
    next[outcomeField] = kept.length
      ? outcome.rebuild(kept)
      : (original.startsWith("<ol") ? `<ol><li>${ORIENTATION_DLO}</li></ol>`
        : original.startsWith("<p") ? `<p>${ORIENTATION_DLO}</p>` : ORIENTATION_DLO);
  }
  return { row: next, changed };
}

function logEvent(onEvent, type, message) {
  console.warn(`[week1-orientation] ${type}: ${message}`);
  onEvent?.(type, message);
}

/**
 * Enforce the Week-1 orientation invariant on a generated suggestion before it
 * is persisted as a proposal. Returns a NEW suggestion (only learning-plan
 * Week-1 rows and two-column outline projections may differ) and a report.
 */
function enforceWeek1Orientation({ suggestion, structure, courseDescription = "", instruction = "", onEvent = null } = {}) {
  const report = { repaired: [], issues: [] };
  if (!suggestion || typeof suggestion !== "object" || !Array.isArray(structure?.loops)) {
    return { suggestion, report };
  }
  const working = { ...suggestion };
  const repairedPlanKeys = new Set();
  const explicitEvidence = /(?:reference|orientation|week\s*1)/i.test(String(instruction ?? ""));

  const plans = structure.loops.filter(
    (loop) => loop?.semantic?.confirmed
      ? loop.semantic.role === "learning_plan"
      : (loop?.fields ?? []).length === 7 && (loop?.binding === "learning_plan" || /learning.?plan/i.test(loop?.name ?? ""))
  );

  for (const plan of plans) {
    const rows = working[plan.name];
    if (!Array.isArray(rows)) continue;
    const { weekField, topicField } = learningPlanColumnRoles(plan);
    if (!weekField || !topicField) {
      logEvent(onEvent, "validation_issue", `Cannot map the week and topic columns of '${plan.name}'; Week 1 was left as generated.`);
      report.issues.push({ plan: plan.name, reason: "unmapped_columns" });
      continue;
    }
    const week1Index = rows.findIndex((row) => weekSpanFrom(row?.[weekField])?.start === 1);
    if (week1Index < 0) {
      logEvent(onEvent, "validation_issue", `No Week 1 row found in '${plan.name}'; Week 1 was left as generated.`);
      report.issues.push({ plan: plan.name, reason: "no_week1" });
      continue;
    }
    const laterRow = rows.find((row, index) => index !== week1Index && (weekSpanFrom(row?.[weekField])?.start ?? 0) >= 2) ?? null;
    const outcomeField = findOutcomeField(plan);
    const diagnosis = diagnosisForRow({ row: rows[week1Index], laterRow, topicField, courseDescription });
    if (!diagnosis.needsRepair) continue;

    const { row: repaired, changed } = repairRow({ row: rows[week1Index], topicField, outcomeField, diagnosis });
    if (!changed) {
      logEvent(onEvent, "validation_issue", `Week 1 of '${plan.name}' needs repair but no safe in-place repair was possible; content left unchanged.`);
      report.issues.push({ plan: plan.name, reason: "unsafe_repair" });
      continue;
    }
    working[plan.name] = rows.map((row, index) => index === week1Index ? repaired : row);
    repairedPlanKeys.add(plan.name);
    const reasons = [];
    if (diagnosis.empty) reasons.push("empty");
    if (diagnosis.missingOrientation) reasons.push("missing-orientation");
    if (diagnosis.duplicates.length) reasons.push("duplicate-of-later-week");
    if (diagnosis.hasTopic && !diagnosis.introSupported) reasons.push("unsupported-intro");
    report.repaired.push({ plan: plan.name, week1Index, reasons, explicitEvidence });
    logEvent(onEvent, "week1_repaired", `'${plan.name}' Week 1 repaired (${reasons.join(", ")}); orientation preserved, later weeks untouched.`);
  }

  if (repairedPlanKeys.size) {
    const outlines = structure.loops.filter(
      (loop) => loop?.semantic?.confirmed && loop.semantic.role === "course_outline" && Array.isArray(working[loop.name])
    );
    for (const outline of outlines) {
      try {
        const schedules = buildScheduledBlocks(working, structure, { strict: true });
        const projected = projectScheduledOutline(outline, schedules, working[outline.name], null);
        if (projected) {
          working[outline.name] = projected;
          logEvent(onEvent, "week1_repaired", `Re-projected '${outline.name}' from the repaired learning plan.`);
        } else {
          logEvent(onEvent, "validation_issue", `Outline '${outline.name}' is not a two-column projection; left as generated.`);
          report.issues.push({ plan: outline.name, reason: "non_projection_outline" });
        }
      } catch (error) {
        logEvent(onEvent, "validation_issue", `Could not re-project '${outline.name}' after the Week-1 repair: ${String(error?.message ?? error).slice(0, 160)}`);
        report.issues.push({ plan: outline.name, reason: "projection_failed" });
      }
    }
  }

  return { suggestion: working, report };
}

module.exports = {
  enforceWeek1Orientation,
  // Exported for focused unit tests of the classification policy.
  isOrientationText,
  descriptionNamesIntro,
  topicSupportedByDescription,
  similarTopic,
  parseTopicCell,
  buildTopicCell,
  diagnosisForRow,
  ORIENTATION_TITLE,
  ORIENTATION_BULLETS,
  ORIENTATION_DLO,
};
