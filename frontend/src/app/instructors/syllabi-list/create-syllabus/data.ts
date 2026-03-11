import type { Course } from "./types";

// ─── Static Data ──────────────────────────────────────────────────────────────

export const COURSES: Course[] = [
  {
    id: "ccs101",
    code: "CCS 101",
    title: "Introduction to Computing",
    units: "3 Units • Lecture/Lab",
  },
  {
    id: "ite204",
    code: "ITE 204",
    title: "Data Structures & Algorithms",
    units: "3 Units • Lecture/Lab",
  },
  {
    id: "cs302",
    code: "CS 302",
    title: "AI Ethics & Society",
    units: "3 Units • Lecture",
  },
  {
    id: "wd102",
    code: "WD 102",
    title: "Web Development II",
    units: "3 Units • Lab Focus",
  },
  {
    id: "it101",
    code: "IT 101",
    title: "Information Tech Fundamentals",
    units: "3 Units • Complete Syllabus",
    locked: true,
  },
];

export const YEAR_META: Record<string, { label: string; current?: boolean }> = {
  "23-24": { label: "Previous (Archive)" },
  "24-25": { label: "Current Year", current: true },
  "25-26": { label: "Upcoming Year" },
};
