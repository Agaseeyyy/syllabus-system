export interface CourseCodeStatus {
  className: string;
  label: string;
}

export function getCourseCodeStatus(status?: string): CourseCodeStatus {
  const s = status?.toUpperCase();
  if (s === "CHECKED" || status === "Checked") {
    return {
      className: "border-chart-2/30 bg-chart-2/10 text-chart-2",
      label: "Checked",
    };
  }
  if (s === "APPROVED") {
    return {
      className: "border-chart-2/30 bg-chart-2/10 text-chart-2",
      label: "Approved",
    };
  }
  if (s === "REVISION" || s === "REVISION NEEDED") {
    return {
      className: "border-destructive/30 bg-destructive/10 text-destructive",
      label: "Revision Needed",
    };
  }
  if (s === "DRAFT") {
    return {
      className: "border-border bg-muted/50 text-muted-foreground",
      label: "Draft",
    };
  }
  if (s === "AWAITING CHECK" || status === "Awaiting Check") {
    return {
      className: "border-chart-3/30 bg-chart-3/10 text-chart-3",
      label: "Awaiting Check",
    };
  }
  return {
    className: "border-chart-3/30 bg-chart-3/10 text-chart-3",
    label: "Pending Review",
  };
}
