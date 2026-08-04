import { SemesterValue } from "@/modules/syllabus/types/wizard";
import type { CopilotContext } from "@/modules/syllabus/types/ai";
import { getDynamicAcademicYear } from "@/shared/utils/utils";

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

export const CONTEXT_COPY: Record<
  CopilotContext,
  { title: string; description: string }
> = {
  framework: {
    title: "Course outcome suggestions",
    description:
      "Generate course outcomes from the fixed program outcomes for this syllabus.",
  },
  tlm: {
    title: "TLM alignment ideas",
    description:
      "Regenerate the teaching-learning matrix from the course context and current outcomes.",
  },
  requirements: {
    title: "Course requirement ideas",
    description:
      "Generate course requirements that keep assessment evidence aligned with outcomes.",
  },
  resources: {
    title: "Reference suggestions",
    description:
      "Generate updated references for the current syllabus draft.",
  },
  unsupported: {
    title: "AI suggestions",
    description:
      "Open Curriculum Framework, TLM, or Course Requirements to see context-aware suggestions.",
  },
};

export const DOCX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const MESSAGES = [
  "Creating draft workspace...",
  "Applying course metadata...",
  "Preparing AI context...",
] as const;

/** Loops expanded to an exact row count in the draft editor (none by default). */
export const FIXED_LOOP_LENGTHS: Record<string, number> = {};

export const MIN_LOOP_LENGTHS: Record<string, number> = {};

/** Optional upper bound on rows per loop (draft normalize + editor). */
export const MAX_LOOP_LENGTHS: Record<string, number> = {};

export const NORMAL_ROW_TYPE = "normal";
export const CARE_WEEK_ROW_TYPE = "care_week";
export const ROW_TYPE_FIELD = "row_type";
