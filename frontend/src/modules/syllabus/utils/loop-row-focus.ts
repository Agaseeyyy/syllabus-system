import { plainText } from "./plain-text";

const WEEK_LABEL_PATTERN = /\bweeks?\s*(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?/i;
const WEEK_FIELD_NAME = /week|time_frame/i;

type WeekMatchableField = {
  name: string;
  binding?: string;
  semantic?: { role?: string };
};

/**
 * Canonical week token so proposal labels ("Week 1", "Weeks 4-5") compare
 * equal to draft cells carrying the same span plus extra copy.
 */
export function normalizeWeekLabel(value: unknown): string | null {
  const text = plainText(value);
  if (!text) return null;
  const match = WEEK_LABEL_PATTERN.exec(text);
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : start;
  if (!Number.isInteger(start) || !Number.isInteger(end)) return null;
  return start === end ? `week ${start}` : `weeks ${start}-${end}`;
}

function weekFieldNames(fields: readonly WeekMatchableField[]): string[] {
  const names: string[] = [];
  const add = (name: string | undefined) => {
    if (name && !names.includes(name)) names.push(name);
  };

  for (const field of fields) {
    if (field.semantic?.role === "week_range" || field.binding === "week_range") add(field.name);
  }
  for (const name of ["time_frame", "time_frame_and_contact_hours", "time_frame_contact_hours"]) add(name);
  for (const field of fields) {
    if (WEEK_FIELD_NAME.test(field.name)) add(field.name);
  }
  return names;
}

/**
 * Resolves the draft row for a proposal target: exact normalized week label
 * first, then the target's own row index clamped to the rows that exist.
 */
export function findLoopRowIndexForWeek({
  rows,
  fields,
  week,
  fallbackIndex,
}: {
  rows: ReadonlyArray<Record<string, unknown>>;
  fields: readonly WeekMatchableField[];
  week?: string | null;
  fallbackIndex: number;
}): number {
  if (rows.length === 0) return 0;

  const fallback = Math.min(
    Math.max(0, Number.isFinite(fallbackIndex) ? Math.trunc(fallbackIndex) : 0),
    rows.length - 1,
  );
  const wanted = normalizeWeekLabel(week);
  if (!wanted) return fallback;

  for (const fieldName of weekFieldNames(fields)) {
    for (let index = 0; index < rows.length; index += 1) {
      if (normalizeWeekLabel(rows[index]?.[fieldName]) === wanted) return index;
    }
  }
  return fallback;
}
