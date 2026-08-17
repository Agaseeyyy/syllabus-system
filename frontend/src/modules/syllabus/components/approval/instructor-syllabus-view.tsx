"use client";

import { useState } from "react";

import { Badge } from "@/shared/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";

import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";
import { InstructorSyllabusReadonlyView } from "@/modules/syllabus/components/approval/instructor-syllabus-readonly-view";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import type { ActivityLog } from "@/shared/types/approval";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending Review",
  DRAFT: "Draft",
  REVISION: "Under Revision",
  APPROVED: "Approved",
};

const DESCRIPTION: Record<string, string> = {
  APPROVED: "This syllabus has been approved and is now locked for editing.",
  PENDING:
    "Awaiting program chair review. You'll be able to respond to comments once the review returns.",
  DRAFT: "Review your syllabus as submitted. Use Edit to make changes.",
  REVISION:
    "Review the open revision comments, then use Edit to make changes and resubmit.",
};

export function InstructorSyllabusView({
  syllabi,
  initialComments,
}: {
  syllabi: SyllabusDraft;
  initialComments: ActivityLog[];
}) {
  const status = syllabi.status;
  const editable = status === "DRAFT" || status === "REVISION";
  const [mode, setMode] = useState<"view" | "edit">("view");

  const latestRejection = [...initialComments]
    .filter((log) => log.action === "REJECTED")
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )[0];

  const revisionBanner =
    status === "REVISION" ? (
      <div className="flex flex-col gap-2 border-chart-3/30 bg-chart-3/10 px-4 py-3">
        <div className="flex items-center gap-3">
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
        {latestRejection ? (
          <div className="flex items-start gap-2 border-l-2 border-chart-3/40 pl-2">
            {latestRejection.actor?.image ? (
              <Avatar size="sm" className="mt-0.5">
                <AvatarImage
                  src={latestRejection.actor.image}
                  alt={latestRejection.actor.name ?? ""}
                />
                <AvatarFallback>
                  {(latestRejection.actor.name ?? "?").slice(0, 2)}
                </AvatarFallback>
              </Avatar>
            ) : null}
            <div className="min-w-0">
              <p className="text-xs font-medium text-foreground">
                {latestRejection.actor?.name ?? "Someone"} returned this for
                revision
              </p>
              {latestRejection.note ? (
                <p className="mt-0.5 text-xs text-foreground/90">
                  {latestRejection.note}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    ) : null;

  if (editable && mode === "edit") {
    return (
      <>
        {revisionBanner}
        <div className="min-h-0 flex-1 overflow-hidden">
          <DraftSyllabusLayout
            syllabi={syllabi}
            initialComments={initialComments}
          />
        </div>
      </>
    );
  }

  const readonlyView = (
    <InstructorSyllabusReadonlyView
      syllabi={syllabi}
      initialComments={initialComments}
      statusLabel={STATUS_LABEL[status] ?? status}
      description={DESCRIPTION[status] ?? "Review the syllabus and its comments."}
      onEdit={editable ? () => setMode("edit") : undefined}
    />
  );

  if (status === "REVISION") {
    return (
      <>
        {revisionBanner}
        {readonlyView}
      </>
    );
  }

  return readonlyView;
}
