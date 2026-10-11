export type RequirementColumnRole = "period" | "timeframe" | "tasks";
export type RequirementPeriod = "midterm" | "final";
export type RequirementRowBinding = RequirementPeriod | "template";

export function getRequirementColumnRole(field: {
  name: string;
  label?: string;
  binding?: string;
}): RequirementColumnRole | undefined {
  switch (field.binding) {
    case "requirement_period": return "period";
    case "requirement_timeframe": return "timeframe";
    case "requirement_tasks": return "tasks";
  }
  return undefined;
}

export function getRequirementRowBinding(
  row: Record<string, string>,
  fields: { name: string; label?: string; binding?: string }[],
): RequirementPeriod | undefined {
  const text = fields
    .filter((field) => getRequirementColumnRole(field) === "period")
    .map((field) => row[field.name] ?? "")
    .join(" ")
    .replace(/<[^>]*>/g, " ")
    .toLowerCase();
  const midterm = /\bmid\s*[- ]?\s*term\b/.test(text);
  const final = /\bfinal(?:s| term)?\b/.test(text);
  return midterm === final ? undefined : midterm ? "midterm" : "final";
}
