import { DraftSyllabusLayout } from "@/modules/syllabus/components/draft/draft-syllabus-layout";

import { fetchSyllabi } from "@/modules/syllabus/actions/fetch-syllabus.action";

export const metadata = {
  title: "Draft Syllabus",
  description: "Draft and edit your syllabus content",
};

// ─── Page — pure Server Component ─────────────────────────────────────────────
// State and overlays live in DraftSyllabusLayout (uses Suspense around URL sync).

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const syllabi = await fetchSyllabi({ id });
  console.dir(syllabi);

  return (
    <>
      <DraftSyllabusLayout syllabi={syllabi} />
    </>
  );
}
