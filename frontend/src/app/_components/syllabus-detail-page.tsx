import { Suspense } from "react";

import { SidebarCollapseOnEnter } from "@/app/_components/sidebar-collapse-on-enter";
import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";
import { ReviewWorkspaceSkeleton } from "@/modules/review/components/workspace/review-workspace-skeleton";
import { SyllabusDocumentView } from "@/modules/review/components/workspace/syllabus-document-view";
import { getComments } from "@/modules/syllabus/data/get-comments";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";
import { getSettings } from "@/modules/settings/data/get-settings";
import { isSyllabusWindowOpen } from "@/modules/settings/utils/is-syllabus-window-open";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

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
  const [syllabi, initialComments, settingsResult, session] = await Promise.all([
    getSyllabus({ id }),
    getComments(id),
    getSettings(),
    requireUser(),
  ]);

  // Hide the submit surfaces once the term deadline passes; admins are exempt,
  // mirroring the backend 403 in assertSyllabusWindowOpen.
  const submitClosed =
    settingsResult.ok &&
    session.user.role !== ROLES.ADMIN &&
    !isSyllabusWindowOpen(settingsResult.data);

  const isEditableStatus =
    syllabi.status === "DRAFT" || syllabi.status === "REVISION";

  const isEditorOpen = canEdit && isEditableStatus && mode === "edit";

  return (
    <>
      <SidebarCollapseOnEnter />
      <Suspense fallback={<ReviewWorkspaceSkeleton />}>
        {isEditorOpen ? (
          <DraftSyllabusLayout
            syllabi={syllabi}
            initialComments={initialComments}
            initialSectionId={section}
            submitClosed={submitClosed}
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
