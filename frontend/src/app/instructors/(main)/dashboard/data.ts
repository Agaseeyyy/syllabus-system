import type { SyllabiCard, TabCounts } from "./types";
export { RECENT_ACTIVITIES } from "@/lib/activity";

// ─── Syllabus cards shown on the dashboard ────────────────────────────────────

export const SYLLABI_CARDS: SyllabiCard[] = [
  {
    id: "ccs101",
    courseCode: "CCS 101",
    courseTitle: "Introduction to Computing",
    updatedAt: "Updated 2 days ago",
    completion: 40,
    status: "Draft",
    color: "primary",
  },
  {
    id: "ite204",
    courseCode: "ITE 204",
    courseTitle: "Data Structures & Algorithms",
    updatedAt: "Updated 3 days ago",
    completion: 100,
    status: "Pending Review",
    color: "chart-3",
  },
  {
    id: "cs302",
    courseCode: "CS 302",
    courseTitle: "AI Ethics & Society",
    updatedAt: "Updated 1 week ago",
    completion: 100,
    status: "Approved",
    color: "chart-2",
  },
  {
    id: "wd102",
    courseCode: "WD 102",
    courseTitle: "Web Development II",
    updatedAt: "Updated 5 days ago",
    completion: 65,
    status: "Revision Needed",
    color: "chart-4",
  },
];

// ─── Tab counts derived from the cards ───────────────────────────────────────

export const TAB_COUNTS: TabCounts = {
  drafts: SYLLABI_CARDS.filter((c) => c.status === "Draft").length,
  pending: SYLLABI_CARDS.filter((c) => c.status === "Pending Review").length,
};
