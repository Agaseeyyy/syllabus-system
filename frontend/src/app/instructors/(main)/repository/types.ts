// ─── Repository types ─────────────────────────────────────────────────────────

export type ArchiveItem = {
  id: string;
  courseCode: string;
  courseTitle: string;
  semester: string;           // e.g. "1st Sem, 2022-2023"
  version: string;            // e.g. "v 3.4"
  status: "Finalized" | "Archived" | "Deprecated";
  instructorInitials: string; // e.g. "AB"
  instructorColor: "primary" | "chart-2" | "chart-3" | "chart-4";
  category: string;           // e.g. "CS", "IT", "GE", "WD"
};
