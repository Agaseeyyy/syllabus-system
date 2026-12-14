import { Suspense } from "react";

import { SidebarCollapseOnEnter } from "@/app/_components/sidebar-collapse-on-enter";
import { SyllabusRepositoryComparison } from "@/app/_components/syllabus-repository-comparison";
import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";
import { ReviewWorkspaceSkeleton } from "@/modules/review/components/workspace/review-workspace-skeleton";
import { getComments } from "@/modules/syllabus/data/get-comments";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";
import type { CompareCandidate, CompareSource } from "@/modules/repository";
import { getSettings } from "@/modules/settings/data/get-settings";
import { loadAnnotationSettingsForProgram } from "@/modules/settings/actions/annotation-settings.action";
import { isSyllabusWindowOpen } from "@/modules/settings/utils/is-syllabus-window-open";
import { AnnotationDimensionsProvider } from "@/shared/components/forms/annotation-dimensions-context";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function SyllabusDetailPage({
  id,
  mode,
  section,
  compareWith,
  compareSource,
}: {
  id: string;
  mode?: string;
  section?: string;
  compareWith?: string;
  compareSource?: CompareSource;
}) {
  const [
    syllabi,
    initialComments,
    settingsResult,
    session,
    currentSyllabiResult,
  ] = await Promise.all([
    getSyllabus({ id }),
    getComments(id),
    getSettings(),
    requireUser(),
    getSyllabusList(),
  ]);

  const currentCandidates: CompareCandidate[] = currentSyllabiResult.ok
    ? currentSyllabiResult.data.map((item) => ({
        id: item.id,
        courseCode: item.courses.courseCode,
        title: item.courses.title,
        academicYear: item.academicYear,
        semester: item.semester,
      }))
    : [];

  if (!currentSyllabiResult.ok) {
    console.error(
      "Failed to load current syllabus comparison candidates:",
      currentSyllabiResult.error,
    );
  }

  // Hide the submit surfaces once the term deadline passes; admins are exempt,
  // mirroring the backend 403 in assertSyllabusWindowOpen.
  const submitClosed =
    settingsResult.ok &&
    session.user.role !== ROLES.ADMIN &&
    !isSyllabusWindowOpen(settingsResult.data);

  const isEditableStatus =
    syllabi.status === "DRAFT" || syllabi.status === "REVISION";

  const isOwner = syllabi.creator?.id === session.user.id;
  const isAssigned =
    syllabi.instructors?.some((instructor) => instructor.id === session.user.id) ??
    false;
  const canEdit = isOwner || isAssigned;
  const isEditorOpen = canEdit && isEditableStatus && mode === "edit";

  // Per-program highlight dimensions for marks in the draft below. A load
  // failure leaves the built-in palette rules in globals.css in charge.
  const annotationSettings = syllabi.programId
    ? await loadAnnotationSettingsForProgram(syllabi.programId)
    : null;
  const annotationDimensions = annotationSettings?.ok ? annotationSettings.data.dimensions : undefined;

  return (
    <AnnotationDimensionsProvider dimensions={annotationDimensions}>
      <SidebarCollapseOnEnter />
      <Suspense fallback={<ReviewWorkspaceSkeleton />}>
        {isEditorOpen ? (
          <DraftSyllabusLayout
            syllabi={syllabi}
            initialComments={initialComments}
            initialSectionId={section}
            submitClosed={submitClosed}
            termWeeks={settingsResult.ok ? settingsResult.data.termWeeks : undefined}
          />
        ) : (
          <SyllabusRepositoryComparison
            key={
              compareWith
                ? `${compareSource ?? "repository"}:${compareWith}`
                : "single-syllabus"
            }
            syllabi={syllabi}
            initialComments={initialComments}
            canEdit={canEdit}
            canManageSyllabus={isOwner}
            compareWith={compareWith}
            compareSource={compareSource}
            currentCandidates={currentCandidates}
          />
        )}
      </Suspense>
    </AnnotationDimensionsProvider>
  );
}

export async function SyllabusDetailRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    mode?: string;
    section?: string;
    compare?: string;
    compareSource?: string;
  }>;
}) {
  const { id } = await params;
  const {
    mode,
    section,
    compare: compareWith,
    compareSource: rawCompareSource,
  } = await searchParams;
  const compareSource: CompareSource | undefined =
    rawCompareSource === "current" || rawCompareSource === "repository"
      ? rawCompareSource
      : undefined;

  return (
    <SyllabusDetailPage
      id={id}
      mode={mode}
      section={section}
      compareWith={compareWith}
      compareSource={compareSource}
    />
  );
}
