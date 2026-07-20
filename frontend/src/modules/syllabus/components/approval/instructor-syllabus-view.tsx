"use client";

import { LockIcon } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Card } from "@/shared/components/ui/card";

import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";
import { InstructorRevisionComments } from "@/modules/syllabus/components/approval/instructor-revision-comments";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending Review",
  DRAFT: "Draft",
  REVISION: "Under Revision",
  APPROVED: "Approved",
};

export function InstructorSyllabusView({ syllabi }: { syllabi: SyllabusDraft }) {
  const status = syllabi.status;
  const locked = status === "PENDING" || status === "APPROVED";

  if (locked) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4">
        <Card className="flex items-center gap-3 border-chart-3/30 bg-chart-3/10 p-3">
          <LockIcon className="size-4 shrink-0 text-chart-3" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">
              Editing disabled — status:{" "}
              <span className="font-medium">
                {STATUS_LABEL[status] ?? status}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              {status === "APPROVED"
                ? "This syllabus has been approved."
                : "Awaiting program chair review."}
              {" "}Resolve any open comments, then resubmit when editing reopens.
            </p>
          </div>
        </Card>

        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden p-3">
          <p className="mb-2 text-sm font-semibold text-foreground">
            Open Revision Comments
          </p>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <InstructorRevisionComments id={syllabi.id} />
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4">
      {status === "REVISION" ? (
        <Card className="flex items-center gap-3 border-chart-3/30 bg-chart-3/10 p-3">
          <Badge
            variant="outline"
            className="border-chart-3/30 bg-chart-3/10 text-chart-3"
          >
            Revision
          </Badge>
          <p className="text-xs text-muted-foreground">
            Address the open comments below, then submit for review again.
          </p>
        </Card>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden">
        <DraftSyllabusLayout syllabi={syllabi} />
      </div>

      <Card className="flex min-h-0 flex-col overflow-hidden p-3">
        <p className="mb-2 text-sm font-semibold text-foreground">
          Open Revision Comments
        </p>
        <div className="max-h-48 overflow-y-auto">
          <InstructorRevisionComments id={syllabi.id} />
        </div>
      </Card>
    </div>
  );
}
