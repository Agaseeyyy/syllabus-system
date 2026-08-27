"use client";

import { useState } from "react";

import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";
import {
  InstructorRevisionPanel,
  InstructorRevisionPanelContent,
} from "@/modules/syllabus/components/approval/instructor-revision-panel";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import type { ActivityLog } from "@/shared/types/approval";

export function InstructorSyllabusView({
  syllabi,
  initialComments,
}: {
  syllabi: SyllabusDraft;
  initialComments: ActivityLog[];
}) {
  const status = syllabi.status;
  const editable = status === "DRAFT" || status === "REVISION";
  const [mode, setMode] = useState<"view" | "edit">(() => {
    if (editable && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mode") === "edit") {
      return "edit";
    }
    return "view";
  });

  if (editable && mode === "edit") {
    return (
      <DraftSyllabusLayout syllabi={syllabi} initialComments={initialComments} />
    );
  }

  return (
    <WorkspaceLayout
      role="instructor"
      id={syllabi.id}
      status={status}
      syllabi={syllabi}
      previewUrl={`/pdf/syllabus/${syllabi.id}/preview`}
      hasPreview
      comments={initialComments}
      activity={initialComments}
      onEdit={editable ? () => setMode("edit") : undefined}
      leftPanel={
        <InstructorRevisionPanel
          id={syllabi.id}
          status={status}
          activity={initialComments}
        />
      }
      mobilePanel={
        <InstructorRevisionPanelContent
          id={syllabi.id}
          status={status}
          activity={initialComments}
        />
      }
    />
  );
}
