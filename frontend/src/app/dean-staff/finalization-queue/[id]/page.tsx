import type { Metadata } from "next";
import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";

export const metadata: Metadata = {
  title: "Finalization Workspace | Dean's Staff",
  description: "Finalize syllabus formatting, watermarking, and release steps.",
};

// Pure Server Component — all state and animations live in WorkspaceLayout
export default function WorkspacePage() {
  return <WorkspaceLayout role="dean-staff" footer={null} />;
}
