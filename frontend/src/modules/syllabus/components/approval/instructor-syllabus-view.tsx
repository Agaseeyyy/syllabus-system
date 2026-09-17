"use client";

import { useRouter } from "next/navigation";

import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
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
  const router = useRouter();
  const status = syllabi.status;
  const editable = status === "DRAFT" || status === "REVISION";

  const handleEdit = () => {
    router.push("?mode=edit");
  };

  return (
    <WorkspaceLayout
      role="instructor"
      id={syllabi.id}
      status={syllabi.checkedAt ? "Checked" : status}
      syllabi={syllabi}
      previewUrl={`/pdf/syllabus/${syllabi.id}/preview`}
      hasPreview
      comments={initialComments}
      activity={initialComments}
      onEdit={editable ? handleEdit : undefined}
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
