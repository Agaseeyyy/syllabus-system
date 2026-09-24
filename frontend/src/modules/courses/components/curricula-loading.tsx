import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { AdminCurriculaView } from "./admin-curricula-view";
import type { AdminCourse, CurriculumEditTarget } from "../types/curriculum";
import type { ProgramOption } from "../types";

const placeholderCourses: AdminCourse[] = Array.from({ length: 6 }, (_, i) => ({
  id: `loading-${i}`,
  courseCode: "IT 101",
  title: "Introduction to Computing",
  units: 3,
  classes: [{ type: "Lecture", hours: 3 }],
  curriculum: [],
}));

const placeholderCurricula: CurriculumEditTarget[] = [
  {
    id: "cur-1",
    name: "BSIT Curriculum",
    programId: "p-1",
    program: { id: "p-1", name: "BSIT" },
    entries: [],
  },
];

const placeholderPrograms: ProgramOption[] = [{ id: "p-1", name: "BSIT" }];

// Streaming skeleton shared by every role's (main)/curricula/loading.tsx.
export function CurriculaLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <AdminCurriculaView
          courses={placeholderCourses}
          curricula={placeholderCurricula}
          programs={placeholderPrograms}
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
