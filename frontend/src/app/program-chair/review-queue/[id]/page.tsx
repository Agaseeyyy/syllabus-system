import type { Metadata } from "next";
import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";

export const metadata: Metadata = {
  title: "Review Workspace | Program Chair",
  description: "Review and approve syllabus submissions.",
};

// Pure Server Component — all state and animations live in WorkspaceLayout
export default function WorkspacePage() {
  return <WorkspaceLayout role="program-chair" />;
}
