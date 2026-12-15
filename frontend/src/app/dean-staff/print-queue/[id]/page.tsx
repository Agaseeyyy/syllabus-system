import { Suspense } from "react";
import type { Metadata } from "next";

import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
import { ReviewWorkspaceSkeleton } from "@/modules/review/components/workspace/review-workspace-skeleton";
import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";
import { getComments } from "@/modules/syllabus/data/get-comments";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";
import { loadAnnotationSettingsForProgram } from "@/modules/settings/actions/annotation-settings.action";
import { AnnotationDimensionsProvider } from "@/shared/components/forms/annotation-dimensions-context";

export const metadata: Metadata = {
  title: "Print Queue Workspace | Dean's Staff",
  description:
    "Print queue workspace: review format, verify standards, print, and mark checked.",
};

// Configured highlight dimensions drive the mark colours in the read-only body
// and in the staff editor. Dean-staff may read any program's dimensions (see
// readProgramAnnotationSettingsForActor), so the print queue gets the program's
// real colours; a load failure returns undefined, which lets the consumers fall
// back to the built-in palette exactly as before.
async function loadAnnotationDimensions(programId?: string) {
  if (!programId) return undefined;
  const settings = await loadAnnotationSettingsForProgram(programId);
  return settings.ok ? settings.data.dimensions : undefined;
}

export default async function DeanStaffPrintQueueWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string; mode?: string; section?: string }>;
}) {
  const { id } = await params;
  const { step, mode, section } = await searchParams;

  // STAFF edit happens on the queue itself: ?mode=edit opens the draft
  // editor here directly; the save permission lives in
  // syllabus.service.updateDraft.
  if (mode === "edit") {
    const [syllabi, initialComments] = await Promise.all([
      getSyllabus({ id }),
      getComments(id),
    ]);
    const annotationDimensions = await loadAnnotationDimensions(syllabi.programId);

    return (
      <AnnotationDimensionsProvider dimensions={annotationDimensions}>
        <Suspense fallback={<ReviewWorkspaceSkeleton />}>
          <DraftSyllabusLayout
            syllabi={syllabi}
            initialComments={initialComments}
            initialSectionId={section}
            breadcrumbHref="/dean-staff/print-queue"
            breadcrumbLabel="Print Queue"
            aiEnabled={false}
          />
        </Suspense>
      </AnnotationDimensionsProvider>
    );
  }

  const syllabi = await getSyllabus({ id });
  const annotationDimensions = await loadAnnotationDimensions(syllabi.programId);
  const checkStatus = syllabi.checkedAt ? "Checked" : "Awaiting Check";

  return (
    <AnnotationDimensionsProvider dimensions={annotationDimensions}>
      <WorkspaceLayout
        role="dean-staff"
        footer={null}
        id={id}
        status={checkStatus}
        syllabi={syllabi}
        previewUrl={`/pdf/syllabus/${id}/preview`}
        hasPreview
        comments={[]}
        commentEnabled={false}
        step={step}
        editHref={`/dean-staff/print-queue/${id}?mode=edit`}
      />
    </AnnotationDimensionsProvider>
  );
}
