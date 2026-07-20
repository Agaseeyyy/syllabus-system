import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
import { SyllabusReviewPanel } from "@/modules/syllabus/components/approval/syllabus-review-panel";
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
  const syllabus = await fetchSyllabi({ id });

  return (
    <AppPageShell>
      <WorkspaceLayout
        role="program-chair"
        id={id}
        status={syllabus.status}
        footer={
          <SyllabusReviewPanel id={id} status={syllabus.status} />
        }
      />
    </AppPageShell>
  );
}
