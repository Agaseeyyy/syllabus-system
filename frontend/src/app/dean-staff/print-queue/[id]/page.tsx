import { Suspense } from "react";
import type { Metadata } from "next";

import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
import { ReviewWorkspaceSkeleton } from "@/modules/review/components/workspace/review-workspace-skeleton";
import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";
import { getComments } from "@/modules/syllabus/data/get-comments";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";

export const metadata: Metadata = {
  title: "Print Queue Workspace | Dean's Staff",
  description:
    "Print queue workspace: review format, verify standards, print, and mark checked.",
};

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

    return (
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
    );
  }

  const syllabi = await getSyllabus({ id });
  const checkStatus = syllabi.checkedAt ? "Checked" : "Awaiting Check";

  return (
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
  );
}
