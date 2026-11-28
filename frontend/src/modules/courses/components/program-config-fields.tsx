"use client";

import type { ProgramPlanEditTarget } from "@/modules/courses/types/program-plan";
import { Label } from "@/shared/components/ui/label";

type Props = {
  plan: ProgramPlanEditTarget;
};

/** A plan is the program itself, so its identity is read-only here. */
export function ProgramConfigFields({ plan }: Props) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1">
        <Label>Program</Label>
        <p className="text-sm text-muted-foreground">{plan.name}</p>
      </div>
      <div className="flex flex-col gap-1">
        <Label>Degree program</Label>
        <p className="text-sm text-muted-foreground">
          {plan.program?.name ?? plan.name}
        </p>
      </div>
    </div>
  );
}
