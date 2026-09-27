"use client";

import { useRouter } from "next/navigation";

import { WorkspaceLayout } from "./workspace-layout";
import {
  InstructorRevisionPanel,
  InstructorRevisionPanelContent,
} from "@/modules/syllabus";
import type { SyllabusDraft } from "@/shared/types/syllabus";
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
          courseCode={syllabi.course?.courseCode}
          courseTitle={syllabi.course?.title}
        />
      }
      mobilePanel={
        <InstructorRevisionPanelContent
          id={syllabi.id}
          status={status}
          activity={initialComments}
          courseCode={syllabi.course?.courseCode}
          courseTitle={syllabi.course?.title}
        />
      }
    />
  );
}
