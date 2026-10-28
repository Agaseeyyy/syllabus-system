import type { SyllabusContents, TemplateStructure } from "@/shared/types/syllabus";
import type { ScheduleCoverage } from "@/modules/syllabus/types/ai";
import { plainText } from "./plain-text";

const WEEK_PATTERN = /\bweeks?\s*(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/i;
const CARE_PATTERN = /\bcare\s*week\b/i;

export function rowWeekText(row: Record<string, unknown>): string | null {
  for (const [key, value] of Object.entries(row)) {
    if (key.startsWith("_")) continue;
    const text = plainText(value);
    if (text && (WEEK_PATTERN.test(text) || CARE_PATTERN.test(text))) return text;
  }
  return null;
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
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const text = rowWeekText(row as Record<string, unknown>);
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
