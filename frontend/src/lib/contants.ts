import { SemesterValue } from "@/app/instructors/syllabi-list/create-syllabus/types";
import { getDynamicAcademicYear } from "./utils";

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL + "/api";

export const SEMESTERS: {
  value: SemesterValue;
  label: string;
  short: string;
  range: string;
}[] = [
  {
    value: "1st Semester",
    label: "1st Semester",
    short: "1st",
    range: "Aug – Dec",
  },
  {
    value: "2nd Semester",
    label: "2nd Semester",
    short: "2nd",
    range: "Jan – May",
  },
];

export const YEARS = getDynamicAcademicYear();

export const GET_CURRENT_YEAR = getDynamicAcademicYear().find(
  (year) => year.current,
);
