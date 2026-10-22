import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { SyllabiDataTable } from "./syllabi-data-table";
import type { InstructorSyllabus } from "../../types/instructor-syllabus";
import type { SyllabiListState } from "../../types/syllabi-list";
import { SYLLABI_DEFAULT_SORT } from "../../types/syllabi-list";

// A literal rather than new Date(): a module-scope clock read fails the build under Cache Components.
const placeholderSyllabi: InstructorSyllabus[] = Array.from({ length: 8 }, (_, i) => ({
  id: `loading-${i}`,
  creatorId: null,
  status: "DRAFT",
  updatedAt: "2025-01-01T00:00:00.000Z",
  archived: false,
  academicYear: "2025-2026",
  semester: "1st Semester",
  yearLevel: 1,
  courses: { id: `c-${i}`, courseCode: "IT 101", title: "Introduction to Computing" },
  programs: [{ id: "p-1", name: "BSIT" }],
  curriculum: { id: "cur-1", name: "BSIT Curriculum" },
  instructors: [{ id: "i-1", name: "Jane Doe" }],
}));

const placeholderQuery = {
  scope: "mine",
  q: "",
  status: "all",
  academicYear: "2025-2026",
  semester: "1st Semester",
  sort: SYLLABI_DEFAULT_SORT,
} satisfies SyllabiListState;

/**
 * Bare loading state shared by the Suspense fallback and the three route
 * `loading.tsx` files; those wrap it in AppPageShell.
 */
export function SyllabiListLoading() {
  return (
    <PhantomSkeleton>
      <SyllabiDataTable
        data={placeholderSyllabi}
        total={placeholderSyllabi.length}
        page={1}
        pageSize={placeholderSyllabi.length}
        counts={{
          mine: placeholderSyllabi.length,
          all: placeholderSyllabi.length,
        }}
        academicYears={["2025-2026"]}
        semesters={["1st Semester"]}
        query={placeholderQuery}
        templates={[]}
        curricula={[]}
        currentUserId=""
      />
    </PhantomSkeleton>
  );
}
