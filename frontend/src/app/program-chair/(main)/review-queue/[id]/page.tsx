import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { ProgramChairReviewWorkspace } from "@/modules/review/components/workspace/program-chair-review-workspace";
import { fetchSyllabi } from "@/modules/syllabus/actions/fetch-syllabus.action";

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

  return (
    <AppPageShell>
      <ProgramChairReviewWorkspace syllabi={syllabi} />
    </AppPageShell>
  );
}
