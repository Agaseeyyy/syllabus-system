// ─── ArchiveItem ──────────────────────────────────────────────────────────────

export interface ArchiveItem {
  id: string;
  courseCode: string;
  courseTitle: string;
  semester: string;
  version: string;
  status: "Archived" | "Deprecated" | "Finalized";
  instructorInitials: string;
  instructorColor: "primary" | "chart-2" | "chart-3" | "chart-4";
  category: string;
}
