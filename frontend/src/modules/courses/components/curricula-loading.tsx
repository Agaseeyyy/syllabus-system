import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { AdminCurriculaView } from "./admin-curricula-view";
import type { CurriculumEditTarget } from "../types/curriculum";
import type { ProgramOption } from "../types";

const placeholderCurricula: CurriculumEditTarget[] = [
  {
    id: "cur-1",
    name: "BSIT Curriculum",
    programId: "p-1",
    program: { id: "p-1", name: "BSIT" },
    status: "APPROVED",
    createdById: null,
    entries: [],
  },
];

const placeholderPrograms: ProgramOption[] = [{ id: "p-1", name: "BSIT" }];

// Streaming skeleton shared by every role's (main)/curricula/loading.tsx.
// The empty filter state and `total` matching the placeholder rows are what the
// real page cannot render while the server fetch is still streaming.
export function CurriculaLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <AdminCurriculaView
          curricula={placeholderCurricula}
          courseOptions={[]}
          programs={placeholderPrograms}
          total={placeholderCurricula.length}
          page={1}
          pageSize={9}
          query=""
          programFilter=""
          statusFilter=""
          sort=""
          basePath=""
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
