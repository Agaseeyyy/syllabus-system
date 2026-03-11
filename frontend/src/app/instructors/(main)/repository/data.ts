import type { ArchiveItem } from "./types";

// ─── Archive items shown in the repository ────────────────────────────────────

export const ARCHIVE_ITEMS: ArchiveItem[] = [
  {
    id: "ccs101-2s-2223",
    courseCode: "CCS 101",
    courseTitle: "Intro to Computing",
    semester: "2nd Sem, 2022-2023",
    version: "v 3.4",
    status: "Finalized",
    instructorInitials: "AB",
    instructorColor: "primary",
    category: "CS",
  },
  {
    id: "ite004-2s-2122",
    courseCode: "ITE 004",
    courseTitle: "Data Structures & Algorithms",
    semester: "2nd Sem, 2021-2022",
    version: "v 2.8",
    status: "Archived",
    instructorInitials: "FM",
    instructorColor: "chart-2",
    category: "IT",
  },
  {
    id: "cs302-1s-2122",
    courseCode: "CS 302",
    courseTitle: "AI Ethics & Society",
    semester: "1st Sem, 2021-2022",
    version: "v 4.2",
    status: "Finalized",
    instructorInitials: "AB",
    instructorColor: "primary",
    category: "CS",
  },
  {
    id: "ge004-1s-2021",
    courseCode: "GE 004",
    courseTitle: "Mathematics in the Modern World",
    semester: "1st Sem, 2020-2021",
    version: "v 1.4",
    status: "Deprecated",
    instructorInitials: "JC",
    instructorColor: "chart-3",
    category: "GE",
  },
  {
    id: "wd102-2s-1920",
    courseCode: "WD 102",
    courseTitle: "Web Development II",
    semester: "2nd Sem, 2019-2020",
    version: "v 2.5",
    status: "Finalized",
    instructorInitials: "KF",
    instructorColor: "chart-4",
    category: "WD",
  },
  {
    id: "ite101-1s-1819",
    courseCode: "ITE 101",
    courseTitle: "Intro to IT",
    semester: "1st Sem, 2018-2019",
    version: "v 1.6",
    status: "Deprecated",
    instructorInitials: "KF",
    instructorColor: "chart-4",
    category: "IT",
  },
  {
    id: "cs201-2s-2021",
    courseCode: "CS 201",
    courseTitle: "Discrete Mathematics",
    semester: "2nd Sem, 2020-2021",
    version: "v 3.1",
    status: "Archived",
    instructorInitials: "FM",
    instructorColor: "chart-2",
    category: "CS",
  },
];

// ─── Filter options ───────────────────────────────────────────────────────────

export const ACADEMIC_YEARS: string[] = [
  "All Years",
  "2022-2023",
  "2021-2022",
  "2020-2021",
  "2019-2020",
  "2018-2019",
];

export const CATEGORIES: string[] = [
  "All Categories",
  "CS",
  "IT",
  "GE",
  "WD",
];

export const INSTRUCTORS: string[] = [
  "All Instructors",
  "AB",
  "FM",
  "JC",
  "KF",
];
