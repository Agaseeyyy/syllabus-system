import {
  computeAnnotationCoverage,
  getTopicContentField,
  isAiEditableTemplateField,
  readSdgIds,
  SDG_FOCUS_ATTRIBUTE,
  TOPIC_SDG_IDS,
} from "@syllabus-system/shared";

import type { CopilotWarning, ScheduleCoverage } from "@/modules/syllabus/types/ai";
import { CARE_WEEK_ROW_TYPE, ROW_TYPE_FIELD } from "@/modules/syllabus/lib/constants";
import type { SyllabusContents, TemplateLoop, TemplateStructure } from "@/shared/types/syllabus";
import { computeScheduleCoverage, isCareWeekText, rowWeekText } from "./schedule-coverage";
import { plainText } from "./plain-text";

function displayLabel(entry: { label?: string; name: string }): string {
  return entry.label ?? entry.name.replace(/_/g, " ");
}

function scheduleSiblingLabels(
  contents: SyllabusContents | null | undefined,
  structure: TemplateStructure | null | undefined,
  planKey: string | null,
): string[] {
  return (structure?.loops ?? [])
    .filter((loop) => loop.name !== planKey && loop.aiConfig?.enabled !== false)
    .filter((loop) => !(loop.semantic?.confirmed && loop.semantic.role === "references"))
    .filter((loop) => {
      const rows = contents?.[loop.name];
      if (!Array.isArray(rows) || rows.length === 0) return false;
      const withWeeks = rows.filter((row) => rowWeekText(row)).length;
      return withWeeks / rows.length >= 0.5;
    })
    .map(displayLabel)
    .slice(0, 2);
}

function describeList(labels: string[]): string {
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

function scheduleWarning(
  coverage: ScheduleCoverage | null,
  contents: SyllabusContents | null | undefined,
  structure: TemplateStructure | null | undefined,
): CopilotWarning | null {
  if (!coverage) return null;
  if (coverage.overTerm) {
    return {
      id: "schedule",
      title: "Schedule exceeds the term",
      detail: `The plan runs through Week ${coverage.coveredThrough}, but the term is ${coverage.termWeeks} weeks.`,
    };
  }
  const uncovered = [...coverage.gaps, ...coverage.missingWeeks].sort((a, b) => a - b);
  if (uncovered.length === 0) return null;
  const plan = (structure?.loops ?? []).find(
    (loop) => loop.semantic?.confirmed && loop.semantic.role === "learning_plan",
  );
  const labels = [
    plan ? displayLabel(plan) : "learning plan",
    ...scheduleSiblingLabels(contents, structure, plan?.name ?? null),
  ];
  const actionable = coverage.missingWeeks.length > 0 && coverage.gaps.length === 0;
  return {
    id: "schedule",
    title: coverage.missingWeeks.length > 0 ? "Schedule is short of the term" : "Schedule has a gap",
    detail: `${coverage.coveredWeeks} of ${coverage.termWeeks} weeks are scheduled. ${describeWeeks(uncovered)} ${uncovered.length === 1 ? "is" : "are"} not covered.`,
    ...(actionable ? {
      action: {
        label: "Adjust schedule",
        instruction: `Adjust only the existing topics in the ${describeList(labels)} so the schedule covers Weeks 1 to ${coverage.termWeeks} and the CARE weeks sit at Weeks ${midtermCareWeek(coverage.termWeeks)} and ${coverage.termWeeks}; shift week ranges only, do not change content or add rows.`,
        request: { kind: "schedule_fit", termWeeks: coverage.termWeeks, normalizeCare: true },
      },
    } : {}),
  };
}

function describeWeeks(weeks: number[]): string {
  if (weeks.length === 1) return `Week ${weeks[0]}`;
  if (weeks.length === 2) return `Weeks ${weeks[0]} and ${weeks[1]}`;
  const rest = weeks.length - 2;
  return `Weeks ${weeks[0]}, ${weeks[1]} and ${rest} other${rest === 1 ? "" : "s"}`;
}

/** Mirrors the institutional CARE target in prompts.js:506 / careTargetsFor(). */
function midtermCareWeek(termWeeks: number): number {
  return Math.max(2, Math.floor((termWeeks - 2) / 2) + 1) + 1;
}

function emptyCellStats(contents: SyllabusContents | null | undefined, structure: TemplateStructure | null | undefined) {
  let cells = 0;
  const labels: string[] = [];
  const keys: string[] = [];
  for (const loop of structure?.loops ?? []) {
    if (loop.aiConfig?.enabled === false) continue;
    if (loop.semantic?.confirmed && loop.semantic.role === "references") continue;
    const rows = contents?.[loop.name];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const fields = (loop.fields ?? []).filter((field) => isAiEditableTemplateField(field, loop));
    if (fields.length === 0) continue;
    let empty = 0;
    for (const row of rows) {
      for (const field of fields) {
        if (!plainText(row?.[field.name])) empty += 1;
      }
    }
    if (empty > 0) {
      cells += empty;
      labels.push(loop.label ?? loop.name);
      keys.push(loop.name);
    }
  }
  // Scalar variables are TemplateField-shaped sections too. They hold one
  // value each, so an empty one is exactly one cell in one section. The
  // references variable keeps its own dedicated warning; non-AI-editable and
  // already-filled variables never enter this count.
  for (const variable of structure?.variables ?? []) {
    if (variable.aiConfig?.enabled === false) continue;
    if (variable.semantic?.confirmed && variable.semantic.role === "references") continue;
    if (!isAiEditableTemplateField(variable)) continue;
    if (plainText(contents?.[variable.name])) continue;
    cells += 1;
    labels.push(variable.label ?? variable.name);
    keys.push(variable.name);
  }
  return { cells, sections: labels.length, firstLabel: labels[0] ?? null, labels, keys };
}

/**
 * Topic cells learn their SDGs by a confirmed learning_content field on a
 * confirmed learning_plan loop. Mapped means either a private row `_sdgIds`
 * payload or the rendered SDG Focus footer legacy documents still carry.
 * CARE and blank topic rows are not topics, so they never count here. CARE
 * rows are recognised by row_type or by the CARE WEEK text marker in the topic.
 */
function topicSdgStats(contents: SyllabusContents | null | undefined, structure: TemplateStructure | null | undefined) {
  let unmapped = 0;
  let total = 0;
  let sections = 0;
  let firstLabel: string | null = null;
  for (const loop of structure?.loops ?? []) {
    if (loop.aiConfig?.enabled === false) continue;
    const topicField = getTopicContentField(loop);
    if (!topicField) continue;
    const rows = contents?.[loop.name];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    let loopUnmapped = 0;
    for (const row of rows) {
      if (row?.[ROW_TYPE_FIELD] === CARE_WEEK_ROW_TYPE) continue;
      const rawTopic = row?.[topicField.name];
      // CARE week rows are non-instructional even when the clone carries the
      // marker in the topic text instead of a row_type. They never carry SDGs.
      if (isCareWeekText(rawTopic) || !plainText(rawTopic)) continue;
      total += 1;
      const hasIds = readSdgIds(row?.[TOPIC_SDG_IDS]).length > 0;
      const html = typeof rawTopic === "string" ? rawTopic : "";
      const hasRenderedFooter =
        html.includes(`${SDG_FOCUS_ATTRIBUTE}="true"`) ||
        html.includes(`${SDG_FOCUS_ATTRIBUTE}='true'`);
      if (!hasIds && !hasRenderedFooter) loopUnmapped += 1;
    }
    if (loopUnmapped > 0) {
      unmapped += loopUnmapped;
      sections += 1;
      firstLabel ??= loop.label ?? loop.name;
    }
  }
  return { unmapped, total, sections, firstLabel };
}

function referenceEntry(structure: TemplateStructure | null | undefined) {
  return [...(structure?.loops ?? []), ...(structure?.variables ?? [])].find((entry) =>
    entry.semantic?.confirmed && entry.semantic.role === "references" && entry.aiConfig?.enabled !== false);
}

function referenceSectionEmpty(
  entry: NonNullable<ReturnType<typeof referenceEntry>>,
  contents: SyllabusContents | null | undefined,
): boolean {
  const value = contents?.[entry.name];
  if (!Array.isArray(value)) return !plainText(value);
  const loop = entry as TemplateLoop;
  const fields = (loop.fields ?? []).filter((field) => isAiEditableTemplateField(field, loop));
  return value.length === 0 || value.every((row) => fields.every((field) => !plainText(row?.[field.name])));
}

export function computeCopilotWarnings({
  contents,
  structure,
  termWeeks,
}: {
  contents: SyllabusContents | null | undefined;
  structure: TemplateStructure | null | undefined;
  termWeeks: number | null | undefined;
}): CopilotWarning[] {
  const warnings: CopilotWarning[] = [];
  const schedule = scheduleWarning(computeScheduleCoverage({ contents, structure, termWeeks }), contents, structure);
  if (schedule) warnings.push(schedule);
  // An empty bibliography sits behind the empty-cell and topic-SDG cards in the
  // carousel today, so instructors read it as "the fill missed references".
  // It owns a different action, so it comes right after the schedule checks.
  const references = referenceEntry(structure);
  if (references && referenceSectionEmpty(references, contents)) {
    warnings.push({
      id: "references",
      title: "No references added",
      detail: "The references section is empty.",
      action: {
        label: "Add references",
        instruction: "Generate a complete reference list for this course from the library catalog.",
      },
    });
  }

  const empty = emptyCellStats(contents, structure);
  if (empty.cells > 0 && empty.firstLabel) {
    warnings.push({
      id: "empty_fields",
      title: "Empty cells remain",
      detail: `${empty.cells} empty cell${empty.cells === 1 ? "" : "s"} across ${empty.sections} section${empty.sections === 1 ? "" : "s"}.`,
      action: {
        label: "Fill empty cells",
        instruction: `Fill every empty cell in ${describeList(empty.labels)} without changing existing content.`,
        sections: empty.keys,
      },
    });
  }

  const sdg = topicSdgStats(contents, structure);
  if (sdg.unmapped > 0 && sdg.firstLabel) {
    const allUnmapped = sdg.unmapped === sdg.total;
    warnings.push({
      id: "topic_sdgs",
      title: allUnmapped ? "No topic SDGs mapped" : "Topic SDGs are incomplete",
      detail: allUnmapped
        ? `${sdg.unmapped} topic${sdg.unmapped === 1 ? "" : "s"} across ${sdg.sections} section${sdg.sections === 1 ? "" : "s"} ${sdg.unmapped === 1 ? "has" : "have"} no SDG mapped.`
        : `${sdg.unmapped} of ${sdg.total} topics ${sdg.unmapped === 1 ? "has" : "have"} no SDG mapped.`,
      action: {
        label: "Map SDGs",
        instruction: `Add applicable SDGs to every topic in the ${sdg.firstLabel} without changing the topic text.`,
      },
    });
  }

  // One hint for the whole manual annotation layer: the three dimensions are
  // one habit, not three chores. It is deliberately worded as guidance (the
  // panel renders it in a neutral card, not in the amber warning carousel), it
  // names the Highlights group in the ribbon, and it appears only once the
  // document has real text and nothing at all is marked. Never a gate.
  const annotations = computeAnnotationCoverage(contents);
  if (annotations.hasContent && annotations.keys.length === 0) {
    warnings.push({
      id: "annotations",
      title: "Add SDG, GAD and AI highlights",
      detail:
        "Select a statement and press SDG, GAD or AI in the Highlights group of the ribbon, or run Auto-highlight draft. Optional — highlights never block approval.",
    });
  }

  return warnings;
}
