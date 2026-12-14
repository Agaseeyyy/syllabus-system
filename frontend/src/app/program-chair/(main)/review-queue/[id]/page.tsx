import { ProgramChairReviewWorkspace } from "@/modules/review/components/workspace/program-chair-review-workspace";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";
import { getReviewQueueNext } from "@/modules/review/data/get-review-queue";
import { getActivity } from "@/modules/syllabus/data/get-activity";
import { getComments } from "@/modules/syllabus/data/get-comments";
import { loadAnnotationSettingsForProgram } from "@/modules/settings/actions/annotation-settings.action";
import { AnnotationDimensionsProvider } from "@/shared/components/forms/annotation-dimensions-context";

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
  // All four legs still start concurrently; the activity log feeds only the
  // panel's Activity section, so it is handed to the workspace as a promise
  // and streams behind its own Suspense boundary instead of blocking the
  // first flush. getReviewQueueNext stays awaited here: its cached
  // `requireUser` redirect guards the streamed children below.
  const activityPromise = getActivity(id);
  const [syllabi, nextId, initialComments] = await Promise.all([
    getSyllabus({ id }),
    getReviewQueueNext(id),
    getComments(id),
  ]);
  // Configured highlight dimensions drive the coverage footer counts/colours
  // and the mark colours in the review body; a load failure just falls back
  // to the built-ins there.
  const annotationSettings = syllabi.programId
    ? await loadAnnotationSettingsForProgram(syllabi.programId)
    : null;
  const annotationDimensions = annotationSettings?.ok ? annotationSettings.data.dimensions : undefined;

  return (
    <AnnotationDimensionsProvider dimensions={annotationDimensions}>
      <ProgramChairReviewWorkspace
        syllabi={syllabi}
        previewUrl={`/pdf/syllabus/${id}/preview`}
        nextId={nextId ?? undefined}
        initialComments={initialComments}
        activity={activityPromise}
        annotationDimensions={annotationDimensions}
      />
    </AnnotationDimensionsProvider>
  );
}
