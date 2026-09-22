import type { Metadata } from "next";

import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Print Queue Workspace | Dean's Staff",
  description:
    "Print queue workspace: review format, verify standards, print, and mark checked.",
};

export default async function DeanStaffPrintQueueWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { id } = await params;
  const { step } = await searchParams;
  const syllabi = await getSyllabus({ id });
  const checkStatus = syllabi.checkedAt ? "Checked" : "Awaiting Check";

  return (
    <WorkspaceLayout
      role="dean-staff"
      footer={null}
      id={id}
      status={checkStatus}
      syllabi={syllabi}
      previewUrl={`/pdf/syllabus/${id}/preview`}
      hasPreview
      comments={[]}
      commentEnabled={false}
      step={step}
    />
  );
}
