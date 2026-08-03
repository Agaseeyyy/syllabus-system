import type { Metadata } from "next";
import { InstructorSyllabusView } from "@/modules/syllabus/components/approval/instructor-syllabus-view";

import { fetchSyllabi } from "@/modules/syllabus/actions/fetch-syllabus.action";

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
  const syllabi = await fetchSyllabi({ id });
  return {
    title: STATUS_TITLE[syllabi.status] ?? "Syllabus",
    description: "View and manage your syllabus content.",
  };
}

// ─── Page — pure Server Component ─────────────────────────────────────────────
// State and overlays live in DraftSyllabusLayout (uses Suspense around URL sync).

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const syllabi = await fetchSyllabi({ id });

  return (
    <InstructorSyllabusView syllabi={syllabi} />
  );
}
