"use client";

import { useRouter } from "next/navigation";

import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
import {
  InstructorRevisionPanel,
  InstructorRevisionPanelContent,
} from "@/modules/syllabus/components/approval/instructor-revision-panel";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import type { ActivityLog } from "@/shared/types/approval";

/**
 * The full syllabus document. Rendered from every role tree's own detail route;
 * `canEdit` is what separates an author's view from a reviewer's read-only one.
 */
export function SyllabusDocumentView({
  syllabi,
  initialComments,
  canEdit = true,
}: {
  syllabi: SyllabusDraft;
  initialComments: ActivityLog[];
  canEdit?: boolean;
}) {
  const router = useRouter();
  const status = syllabi.status;
  const isEditable = canEdit && (status === "DRAFT" || status === "REVISION");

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
      onEdit={isEditable ? handleEdit : undefined}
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
