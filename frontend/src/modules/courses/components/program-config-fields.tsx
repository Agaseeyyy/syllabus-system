"use client";

import type { ProgramPlanEditTarget } from "@/modules/courses/types/program-plan";

type Props = {
  plan: ProgramPlanEditTarget;
};

/** A plan is the program itself, so its identity is read-only here. */
export function ProgramConfigFields({ plan }: Props) {
  return (
    <div className="shrink-0 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 w-full min-w-0">
      <div className="min-w-0">
        <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
          Program
        </p>
        <p className="text-sm font-medium text-foreground">{plan.name}</p>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
          Degree program
        </p>
        <p className="text-sm font-medium text-foreground">
          {plan.program?.name ?? plan.name}
        </p>
      </div>
    </div>
  );
}
