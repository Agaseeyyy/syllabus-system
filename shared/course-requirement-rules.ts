export type RequirementColumnRole = "period" | "timeframe" | "tasks";
export type RequirementPeriod = "midterm" | "final";
export type RequirementRowBinding = RequirementPeriod | "template";

export function getRequirementColumnRole(field: {
  name: string;
  label?: string;
  binding?: string;
  semantic?: { role: string; confirmed: boolean };
}): RequirementColumnRole | undefined {
  switch (field.semantic?.confirmed ? field.semantic.role : field.binding) {
    case "requirement_period": return "period";
    case "requirement_timeframe": return "timeframe";
    case "requirement_tasks": return "tasks";
  }
  return undefined;
}
