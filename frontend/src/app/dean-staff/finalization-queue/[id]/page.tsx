import type { Metadata } from "next";
import { revalidatePath } from "next/cache";

import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
import { fetchSyllabi } from "@/modules/syllabus/actions/fetch-syllabus.action";
import { getSyllabusPreview } from "@/modules/syllabus/data/get-syllabus-preview";

export const metadata: Metadata = {
  title: "Finalization Workspace | Dean's Staff",
  description: "Finalize syllabus formatting, watermarking, and release steps.",
};

export default async function DeanStaffFinalizationWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { id } = await params;
  const { step } = await searchParams;
  const syllabi = await fetchSyllabi({ id });
  const preview = await getSyllabusPreview(id, syllabi.contents);

  async function retryPreview() {
    "use server";
    revalidatePath(`/dean-staff/finalization-queue/${id}`);
  }

  return (
    <WorkspaceLayout
      role="dean-staff"
      footer={null}
      id={id}
      status={syllabi.status}
      syllabi={syllabi}
      pdfBuffer={preview.ok ? preview.data : undefined}
      pdfError={preview.ok ? undefined : preview.error}
      hasPreview
      comments={[]}
      commentEnabled={false}
      onPdfRetry={retryPreview}
      step={step}
    />
  );
}
