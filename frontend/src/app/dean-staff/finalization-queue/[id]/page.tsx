import { type Metadata } from "next";
import { WorkspaceLayout } from "./components/WorkspaceLayout";

export const metadata: Metadata = {
  title: "Finalization Workspace | Dean's Staff",
  description: "Finalize syllabus formatting, watermarking, and release steps.",
};

// Pure Server Component — all state and animations live in WorkspaceLayout
export default function WorkspacePage() {
  return <WorkspaceLayout />;
}
