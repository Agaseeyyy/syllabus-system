import { Suspense } from "react";

import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";
import { SyllabusDocumentView } from "@/modules/syllabus/components/document/syllabus-document-view";
import { getComments } from "@/modules/syllabus/data/get-comments";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";

const STATUS_TITLES: Record<string, string> = {
  DRAFT: "Draft Syllabus",
  PENDING: "Syllabus Under Review",
  REVISION: "Syllabus Under Revision",
  APPROVED: "Approved Syllabus",
};

export function syllabusStatusTitle(status: string | undefined): string {
  return STATUS_TITLES[status ?? ""] ?? "Syllabus";
}

/**
 * Body of every role's syllabus detail route. Each tree keeps its own page for
 * metadata and its own layout for the sidebar, so this decides only whether the
 * editor or the read-only document opens. A submitted syllabus ignores
 * `?mode=edit`, because only a draft or a returned revision may be edited.
 */
export async function SyllabusDetailPage({
  id,
  mode,
  section,
  canEdit = true,
}: {
  id: string;
  mode?: string;
  section?: string;
  canEdit?: boolean;
}) {
  const [syllabi, initialComments] = await Promise.all([
    getSyllabus({ id }),
    getComments(id),
  ]);

  const isEditorOpen =
    canEdit &&
    (syllabi.status === "DRAFT" || syllabi.status === "REVISION") &&
    mode === "edit";

  if (isEditorOpen) {
    return (
      <Suspense fallback={null}>
        <DraftSyllabusLayout
          syllabi={syllabi}
          initialComments={initialComments}
          initialSectionId={section}
        />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={null}>
      <SyllabusDocumentView
        syllabi={syllabi}
        initialComments={initialComments}
        canEdit={canEdit}
      />
    </Suspense>
  );
}
