"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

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
  initialMode = "view",
}: {
  syllabi: SyllabusDraft;
  initialComments: ActivityLog[];
  initialMode?: "view" | "edit";
}) {
  const searchParams = useSearchParams();
  const queryMode = searchParams.get("mode");
  const status = syllabi.status;
  const editable = status === "DRAFT" || status === "REVISION";
  const [mode, setMode] = useState<"view" | "edit">(
    editable && (initialMode === "edit" || queryMode === "edit") ? "edit" : "view",
  );

  useEffect(() => {
    if (editable && (queryMode === "edit" || initialMode === "edit")) {
      setMode("edit");
    }
  }, [editable, initialMode, queryMode]);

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
