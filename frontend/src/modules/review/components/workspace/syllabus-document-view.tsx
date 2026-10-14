"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";

import { WorkspaceLayout } from "./workspace-layout";
import {
  InstructorRevisionPanel,
  InstructorRevisionPanelContent,
} from "@/modules/syllabus";
import type { SyllabusDraft } from "@/shared/types/syllabus";
import type { ActivityLog } from "@/shared/types/approval";
import type { PdfBuffer } from "@/shared/utils/pdf-helpers";

/**
 * The full syllabus document. Rendered from every role tree's own detail route;
 * `canEdit` is true for the owner or an instructor assigned to this syllabus.
 */
export function SyllabusDocumentView({
  syllabi,
  initialComments,
  canEdit = true,
  canManageSyllabus = canEdit,
  headerActions,
  compareBufferData,
  compareLoading,
  compareError,
  compareMode,
}: {
  syllabi: SyllabusDraft;
  initialComments: ActivityLog[];
  canEdit?: boolean;
  canManageSyllabus?: boolean;
  headerActions?: ReactNode;
  compareBufferData?: PdfBuffer;
  compareLoading?: boolean;
  compareError?: string;
  compareMode?: boolean;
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
      canManageSyllabus={canManageSyllabus}
      canEdit={canEdit}
      headerActions={headerActions}
      compareBufferData={compareBufferData}
      compareLoading={compareLoading}
      compareError={compareError}
      compareMode={compareMode}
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
