import type { SyllabusContents, TemplateLoop, TemplateStructure } from "@/shared/types/syllabus";
import type { ScheduleCoverage } from "@/modules/syllabus/types/ai";
import { plainText } from "./plain-text";

const WEEK_PATTERN = /\bweeks?\s*(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/i;
const CARE_PATTERN = /\bcare\s*week\b/i;
const WEEK_FIELD_NAME = /week|time_frame/i;

/**
 * True when a cell's plain text declares a CARE week (for example
 * "CARE WEEK"). Shares the marker used for CARE week cells in the schedule,
 * so non-instructional rows are recognised the same way everywhere.
 */
export function isCareWeekText(value: unknown): boolean {
  return CARE_PATTERN.test(plainText(value));
}

export function rowWeekText(row: Record<string, unknown>): string | null {
  for (const [key, value] of Object.entries(row)) {
    if (key.startsWith("_")) continue;
    const text = plainText(value);
    if (text && (WEEK_PATTERN.test(text) || CARE_PATTERN.test(text))) return text;
  }
  return null;
}

/**
 * The column the template designates for weeks. Mirrors the backend's
 * weekFieldOf so the warning and the schedule fit read the same cell.
 */
function weekFieldOf(loop: TemplateLoop): string | null {
  return (loop.fields ?? []).find((field) =>
    field.semantic?.role === "week_range" || field.binding === "week_range" || WEEK_FIELD_NAME.test(field.name),
  )?.name ?? null;
}

/**
 * The week text of one row. The designated column wins: scanning every cell
 * instead let a reference like "Course materials from Weeks 1-8" in the first
 * key of the row stand in for that row's own "Week 9", which shifted every
 * later row and invented a gap that the schedule did not have.
 */
function rowDeclaredWeek(row: Record<string, unknown>, weekField: string | null): string | null {
  if (weekField) {
    const declared = plainText(row[weekField]);
    if (declared && (WEEK_PATTERN.test(declared) || CARE_PATTERN.test(declared))) return declared;
  }
  return rowWeekText(row);
}

/**
 * How far the learning plan reaches against the configured term. CARE rows
 * carry no week number, so each one counts as the next week after the rows
 * before it: a trailing CARE row covers the week an imported schedule leaves
 * unnumbered. Returns null when there is no declared learning plan or no week
 * cell to read, so the copilot never guesses on a template it cannot parse.
 */
export function computeScheduleCoverage({
  contents,
  structure,
  termWeeks,
}: {
  contents: SyllabusContents | null | undefined;
  structure: TemplateStructure | null | undefined;
  termWeeks: number | null | undefined;
}): ScheduleCoverage | null {
  if (!Number.isInteger(termWeeks) || (termWeeks as number) < 1) return null;
  const plan = (structure?.loops ?? []).find(
    (loop) => loop.semantic?.confirmed && loop.semantic.role === "learning_plan",
  );
  if (!plan) return null;
  const rows = contents?.[plan.name];
  if (!Array.isArray(rows) || rows.length === 0) return null;

  let coveredThrough = 0;
  let sawWeek = false;
  const covered = new Set<number>();
  const weekField = weekFieldOf(plan);
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const text = rowDeclaredWeek(row as Record<string, unknown>, weekField);
    if (!text) continue;
    sawWeek = true;
    if (CARE_PATTERN.test(text)) {
      const next = coveredThrough + 1;
      covered.add(next);
      coveredThrough = next;
      continue;
    }
    const match = WEEK_PATTERN.exec(text);
    if (!match) continue;
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (!Number.isInteger(start) || !Number.isInteger(end)) continue;
    for (let week = start; week <= end; week += 1) covered.add(week);
    coveredThrough = Math.max(coveredThrough, start, end);
  }
  if (!sawWeek) return null;

  const term = termWeeks as number;
  const missingWeeks = coveredThrough < term
    ? Array.from({ length: term - coveredThrough }, (_, index) => coveredThrough + index + 1)
    : [];
  const gaps = [];
  for (let week = 1; week <= coveredThrough; week += 1) {
    if (!covered.has(week)) gaps.push(week);
  }
  const coveredWeeks = [...covered].filter((week) => week >= 1 && week <= term).length;
  return { coveredThrough, termWeeks: term, coveredWeeks, missingWeeks, gaps, overTerm: coveredThrough > term };
}
