import { AlertCircleIcon } from "lucide-react";

import { AdminCurriculaView } from "@/modules/courses/components/admin-curricula-view";
import { getAdminCourses } from "@/modules/courses/data/get-admin-courses";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export default async function AdminCurriculaPage() {
  const result = await getAdminCourses();

  const courses = result.ok ? result.data.courses : [];
  const curricula = result.ok ? result.data.curricula : [];
  const loadError = result.ok ? null : result.error;

  return (
    <AppPageShell>
      <div className="flex flex-col gap-4">
        {loadError ? (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>Unable to load curricula</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        ) : null}

        <AdminCurriculaView courses={courses} curricula={curricula} />
      </div>
    </AppPageShell>
  );
}
