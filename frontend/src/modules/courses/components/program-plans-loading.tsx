import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { AdminProgramPlansView } from "./admin-program-plans-view";
import type { ProgramPlanEditTarget } from "../types/program-plan";
import type { ProgramOption } from "../types";

const placeholderProgramPlans: ProgramPlanEditTarget[] = [
  {
    id: "cur-1",
    name: "BSIT ProgramPlan",
    programId: "p-1",
    program: { id: "p-1", name: "BSIT" },
    entries: [],
  },
];

const placeholderPrograms: ProgramOption[] = [{ id: "p-1", name: "BSIT" }];

// Streaming skeleton shared by every role's (main)/program-plans/loading.tsx.
// The empty filter state and `total` matching the placeholder rows are what the
// real page cannot render while the server fetch is still streaming.
export function ProgramPlansLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <AdminProgramPlansView
          programPlans={placeholderProgramPlans}
          courseOptions={[]}
          programs={placeholderPrograms}
          total={placeholderProgramPlans.length}
          page={1}
          pageSize={9}
          query=""
          programFilter=""
          sort=""
          basePath=""
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
