import { Circle, CircleCheck } from "lucide-react";
import type { SectionStatus } from "@/modules/syllabus/types/syllabus";

export function StatusIcon({ status }: { status: SectionStatus }) {
  if (status === "done")
    return <CircleCheck className="size-3.5 text-chart-2 shrink-0" />;
  if (status === "active")
    return (
      <span className="size-2 rounded-full bg-primary shrink-0 inline-block" />
    );
  return <Circle className="size-3.5 text-muted-foreground/40 shrink-0" />;
}
