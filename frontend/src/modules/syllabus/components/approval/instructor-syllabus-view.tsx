"use client";

import { LockIcon } from "lucide-react";

import { Card } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { StatusBadge } from "@/shared/components/data-display/status-badge";

import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";
import { InstructorRevisionComments } from "@/modules/syllabus/components/approval/instructor-revision-comments";
import { LockedSyllabusDocument } from "@/modules/syllabus/components/approval/locked-syllabus-document";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import type { ActivityLog } from "@/shared/types/approval";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending Review",
  DRAFT: "Draft",
  REVISION: "Under Revision",
  APPROVED: "Approved",
};

const LOCKED_DESCRIPTION: Record<string, string> = {
  APPROVED:
    "This syllabus has been approved and is now locked for editing.",
  PENDING:
    "Awaiting program chair review. You'll be able to respond to comments once the review returns.",
};

export function InstructorSyllabusView({
  syllabi,
  initialComments,
}: {
  syllabi: SyllabusDraft;
  initialComments: ActivityLog[];
}) {
  const status = syllabi.status;
  const locked = status === "PENDING" || status === "APPROVED";

  if (locked) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-medium tracking-tight text-foreground">
              {STATUS_LABEL[status] ?? status} Syllabus
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {LOCKED_DESCRIPTION[status] ?? "This syllabus is locked."}
            </p>
          </div>
          <StatusBadge status={STATUS_LABEL[status] ?? status} className="mt-1" />
        </div>

        <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:flex-row">
          <Card className="min-h-80 min-w-0 flex-1 overflow-hidden p-0">
            <LockedSyllabusDocument syllabi={syllabi} />
          </Card>

          <Card className="flex max-h-80 w-full shrink-0 flex-col overflow-hidden p-3 lg:max-h-none lg:w-80">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
              <LockIcon className="size-4 text-chart-3" />
              Revision Comments
            </p>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <InstructorRevisionComments
                id={syllabi.id}
                status={status}
                canResolve={false}
                initialComments={initialComments}
              />
            </div>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <>
      {status === "REVISION" ? (
        <div className="flex items-center gap-3 border-chart-3/30 bg-chart-3/10 px-4 py-3">
          <Badge
            variant="outline"
            className="border-chart-3/30 bg-chart-3/10 text-chart-3"
          >
            Revision
          </Badge>
          <p className="text-xs text-muted-foreground">
            Address the open comments below, then submit for review again.
          </p>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden">
        <DraftSyllabusLayout syllabi={syllabi} initialComments={initialComments} />
      </div>
    </>
  );
}
