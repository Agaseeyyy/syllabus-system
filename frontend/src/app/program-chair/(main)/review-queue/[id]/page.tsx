import { ProgramChairReviewWorkspace } from "@/modules/review/components/workspace/program-chair-review-workspace";
import { fetchSyllabi } from "@/modules/syllabus/actions/fetch-syllabus.action";
import { getSyllabusPreview } from "@/modules/syllabus/data/get-syllabus-preview";

export const metadata = {
  title: "Review Syllabus | Program Chair",
  description: "Review, approve, or request revision on a syllabus.",
};

export default async function ReviewQueueDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const syllabi = await fetchSyllabi({ id });
  const preview = await getSyllabusPreview(id, syllabi.contents);

  return (
    <ProgramChairReviewWorkspace
      syllabi={syllabi}
      pdfBuffer={preview.ok ? preview.data : undefined}
      pdfError={preview.ok ? undefined : preview.error}
    />
  );
}
