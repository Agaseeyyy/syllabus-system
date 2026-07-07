"use client";

import { AlertTriangleIcon, CheckCircle2Icon, PencilIcon } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";

type WorkspaceReviewFooterProps = {
  checkedCount: number;
};

export function WorkspaceReviewFooter({
  checkedCount,
}: WorkspaceReviewFooterProps) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-9 items-center justify-center rounded-full bg-muted">
          <AlertTriangleIcon className="text-chart-3" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">Review Status</p>
          <p className="truncate text-sm text-muted-foreground">
            {checkedCount >= 4
              ? "Action required on Outcomes & References"
              : "Continue validating formatting and curriculum requirements"}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline">
          <PencilIcon data-icon="inline-start" />
          Request Changes
        </Button>
        {/*<Button variant="outline">Escalate</Button>*/}
        <Separator
          orientation="vertical"
          className="hidden data-[orientation=vertical]:h-8 lg:block"
        />
        <Button>
          <CheckCircle2Icon data-icon="inline-start" />
          Approve Syllabus
        </Button>
      </div>
    </div>
  );
}
