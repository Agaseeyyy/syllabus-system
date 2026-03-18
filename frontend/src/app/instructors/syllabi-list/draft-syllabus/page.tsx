import { DraftSyllabusLayout } from "./components/DraftSyllabusLayout";

export const metadata = {
  title: "Draft Syllabus",
  description: "Draft and edit your syllabus content",
};

// ─── Page — pure Server Component ─────────────────────────────────────────────
// All state and motion animations are delegated to DraftSyllabusLayout
// (the "use client" boundary), following the same pattern as the dashboard.

export default function Page() {
  return <DraftSyllabusLayout />;
}
