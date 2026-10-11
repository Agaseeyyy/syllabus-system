export const COURSE_GRADING_RULES = {
  LAB: { classStanding: 40, examination: 30, project: 30 },
  NON_LAB: { classStanding: 50, examination: 30, project: 20 },
} as const;

export type CourseGradingType = keyof typeof COURSE_GRADING_RULES;

export type GradingColumnRole = "percentage" | "category" | "criteria" | "description";
export type GradingRowBinding = keyof typeof COURSE_GRADING_RULES.LAB | "total" | "template";

export function getGradingRowBinding(row: Record<string, string>, fields?: { name: string; binding?: string; label?: string }[]): GradingRowBinding | undefined {
  const labelFields = fields?.filter(field => ["category", "criteria"].includes(getGradingColumnRole(field) ?? ""));
  const text = (labelFields?.length ? labelFields.map(field => row[field.name] ?? "") : Object.values(row))
    .join(" ").replace(/<[^>]*>/g, " ").trim().toLowerCase();
  const candidates: [GradingRowBinding, RegExp][] = [
    ["total", /\btotal\b/], ["classStanding", /\bclass\s+standing\b/],
    ["examination", /\bexam(?:ination)?s?\b/], ["project", /\bprojects?\b/],
  ];
  const prefix = candidates.find(([, pattern]) => text.search(pattern) === 0);
  if (prefix) return prefix[0];
  const matches = candidates.filter(([, pattern]) => pattern.test(text));
  return matches.length === 1 ? matches[0][0] : undefined;
}

// Keep the author's formula and markup. Only coefficients beside recognized
// components become tokens; ambiguous formulas require a staff correction.
export function createGradingComputationTemplate(content: string): string {
  return content.replace(
    /((?:class\s+standing|(?:midterm\s+|final\s+)?exam(?:ination)?|project)(?:\s|<[^>]*>)*\((?:\s|<[^>]*>)*)(\d+(?:\.\d+)?)(\s*%?)/gi,
    (_match, prefix: string, number: string, suffix: string) => {
      const label = prefix.replace(/<[^>]*>/g, " ").toLowerCase();
      const key = label.includes("class") ? "classStanding" : label.includes("exam") ? "examination" : "project";
      const percent = suffix.includes("%") || Number(number) > 1;
      return `${prefix}{{grading.${key}${percent ? "Percent" : ""}}}${suffix}`;
    },
  );
}

export function fillGradingComputationTemplate(content: string, grading: { classStanding: number; examination: number; project: number }): string {
  return content.replace(/\{\{grading\.(classStanding|examination|project)(Percent)?\}\}/g,
    (_match, key: keyof typeof grading, percent: string | undefined) => percent ? String(grading[key]) : (grading[key] / 100).toFixed(2));
}

export function getGradingColumnRole(field: { binding?: string; label?: string; name: string }): GradingColumnRole | undefined {
  const explicit = field.binding?.replace(/^grading_/, "");
  if (explicit && ["percentage", "category", "criteria", "description"].includes(explicit)) {
    return explicit as GradingColumnRole;
  }
  const heading = (field.label || field.name).toLowerCase().replace(/[_-]/g, " ").trim();
  if (/percentage|percent|weight|^%$/.test(heading)) return "percentage";
  if (/grade source|description|assessment|deliverable/.test(heading)) return "description";
  if (/category|component/.test(heading)) return "category";
  if (/criteria|criterion/.test(heading)) return "criteria";
  return undefined;
}
