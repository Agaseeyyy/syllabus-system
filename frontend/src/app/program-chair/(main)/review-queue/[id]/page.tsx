import { ProgramChairReviewWorkspace } from "@/modules/review/components/workspace/program-chair-review-workspace";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";
import { getReviewQueue } from "@/modules/review/data/get-review-queue";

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
  const [syllabi, queue] = await Promise.all([
    getSyllabus({ id }),
    getReviewQueue(),
  ]);

  const items = queue.ok ? queue.data.items : [];
  const index = items.findIndex((item) => item.id === id);
  const nextId = index >= 0 ? items[index + 1]?.id : undefined;

  return (
    <ProgramChairReviewWorkspace
      syllabi={syllabi}
      previewUrl={`/pdf/syllabus/${id}/preview`}
      nextId={nextId}
    />
  );
}
