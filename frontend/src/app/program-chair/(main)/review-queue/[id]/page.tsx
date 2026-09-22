import { ProgramChairReviewWorkspace } from "@/modules/review/components/workspace/program-chair-review-workspace";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";
import { getReviewQueueNext } from "@/modules/review/data/get-review-queue";
import { getActivity } from "@/modules/syllabus/data/get-activity";
import { getComments } from "@/modules/syllabus/data/get-comments";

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
  const [syllabi, nextId, initialComments, activity] = await Promise.all([
    getSyllabus({ id }),
    getReviewQueueNext(id),
    getComments(id),
    getActivity(id),
  ]);

  return (
    <ProgramChairReviewWorkspace
      syllabi={syllabi}
      previewUrl={`/pdf/syllabus/${id}/preview`}
      nextId={nextId ?? undefined}
      initialComments={initialComments}
      activity={activity}
    />
  );
}
