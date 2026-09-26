import { Suspense } from "react";

import { SidebarCollapseOnEnter } from "@/app/_components/sidebar-collapse-on-enter";
import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";
import { ReviewWorkspaceSkeleton } from "@/modules/review/components/workspace/review-workspace-skeleton";
import { SyllabusDocumentView } from "@/modules/review/components/workspace/syllabus-document-view";
import { getComments } from "@/modules/syllabus/data/get-comments";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";

/**
 * Body of every role's syllabus detail route. Each tree keeps its own page for
 * metadata and its own layout for the sidebar, so this decides only whether the
 * editor or the read-only document opens. A submitted syllabus ignores
 * `?mode=edit`, because only a draft or a returned revision may be edited.
 * `SidebarCollapseOnEnter` folds the nav to its icon rail on client-side entry
 * so the document/comments panel gets room whether the route is reloaded or
 * clicked into.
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

  return (
    <>
      <SidebarCollapseOnEnter />
      <Suspense fallback={<ReviewWorkspaceSkeleton />}>
        {isEditorOpen ? (
          <DraftSyllabusLayout
            syllabi={syllabi}
            initialComments={initialComments}
            initialSectionId={section}
          />
        ) : (
          <SyllabusDocumentView
            syllabi={syllabi}
            initialComments={initialComments}
            canEdit={canEdit}
          />
        )}
      </Suspense>
    </>
  );
}

/**
 * Route adapter for the editable syllabi-list trees: awaits the segment
 * promises below the page shell, then renders the editor-capable body.
 */
export async function SyllabusDetailRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string; section?: string }>;
}) {
  const { id } = await params;
  const { mode, section } = await searchParams;

  return <SyllabusDetailPage id={id} mode={mode} section={section} />;
}
