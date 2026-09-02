import { Suspense } from "react";
import type { Metadata } from "next";
import { InstructorSyllabusView } from "@/modules/syllabus/components/approval/instructor-syllabus-view";
import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";

import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";
import { getComments } from "@/modules/syllabus/data/get-comments";

const STATUS_TITLE: Record<string, string> = {
  DRAFT: "Draft Syllabus",
  PENDING: "Syllabus Under Review",
  REVISION: "Syllabus Under Revision",
  APPROVED: "Approved Syllabus",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const syllabi = await getSyllabus({ id });
  return {
    title: STATUS_TITLE[syllabi.status] ?? "Syllabus",
    description: "View and manage your syllabus content.",
  };
}

// ─── Page — pure Server Component ─────────────────────────────────────────────
// State and overlays live in DraftSyllabusLayout (uses Suspense around URL sync).

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string; section?: string }>;
}) {
  const { id } = await params;
  const { mode, section } = await searchParams;
  const [syllabi, initialComments] = await Promise.all([
    getSyllabus({ id }),
    getComments(id),
  ]);

  const editable = syllabi.status === "DRAFT" || syllabi.status === "REVISION";
  const isEditMode = editable && mode === "edit";

  if (isEditMode) {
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
      <InstructorSyllabusView
        syllabi={syllabi}
        initialComments={initialComments}
      />
    </Suspense>
  );
}
