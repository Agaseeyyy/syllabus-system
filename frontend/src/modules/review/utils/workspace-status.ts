export interface CourseCodeStatus {
  variant?: "muted";
  tint?: "chart-2" | "chart-3" | "destructive";
  label: string;
}

export function getCourseCodeStatus(status?: string): CourseCodeStatus {
  const s = status?.toUpperCase();
  if (s === "CHECKED" || status === "Checked") {
    return { tint: "chart-2", label: "Checked" };
  }
  if (s === "APPROVED") {
    return { tint: "chart-2", label: "Approved" };
  }
  if (s === "REVISION" || s === "REVISION NEEDED") {
    return { tint: "destructive", label: "Revision Needed" };
  }
  if (s === "DRAFT") {
    return { variant: "muted", label: "Draft" };
  }
  if (s === "AWAITING CHECK" || status === "Awaiting Check") {
    return { tint: "chart-3", label: "Awaiting Check" };
  }
  return { tint: "chart-3", label: "Pending Review" };
}
