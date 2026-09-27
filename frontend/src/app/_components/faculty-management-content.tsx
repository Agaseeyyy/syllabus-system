import { FileQuestion } from "lucide-react";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

import { FacultyManagementView } from "@/modules/dashboard/components/faculty-management-view";
import { getFaculty } from "@/modules/dashboard/data/get-faculty";
import { getPrograms } from "@/modules/courses/data/get-programs";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

/**
 * Body of both the dean-staff and program-chair faculty routes. The pages are
 * identical apart from their metadata and the queue link the view points at, so
 * the fetch, error state and view render live here once; each route keeps only
 * its own `export const metadata` and passes its role's `queuePath`.
 */
export async function FacultyManagementContent({
  queuePath,
}: {
  queuePath: string;
}) {
  const [result, programsResult, session] = await Promise.all([
    getFaculty(),
    getPrograms(),
    requireUser(),
  ]);

  if (!result.ok) {
    return (
      <AppPageShell>
        <div className="py-16">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileQuestion className="size-4" />
              </EmptyMedia>
              <EmptyTitle>Could not load faculty</EmptyTitle>
              <EmptyDescription>{result.error}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      </AppPageShell>
    );
  }

  return (
    <AppPageShell>
      <FacultyManagementView
        faculty={result.data}
        queuePath={queuePath}
        canManage={session.user.role === ROLES.STAFF}
        programs={programsResult.ok ? programsResult.data : []}
      />
    </AppPageShell>
  );
}
