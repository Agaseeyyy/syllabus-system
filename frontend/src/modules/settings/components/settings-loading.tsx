import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { SettingsForm } from "./settings-form";

// A literal rather than new Date(): a module-scope clock read fails the build under Cache Components.
const placeholderSettings = {
  id: "loading",
  academicYear: "2025-2026",
  semester: "1st Semester",
  termWeeks: 18,
  syllabusDeadlineAt: null,
  updatedAt: "2025-01-01T00:00:00.000Z",
};

// Streaming skeleton shared by the admin/dean-staff (main)/settings/loading.tsx.
export function SettingsLoading() {
  return (
    <div className="flex items-center justify-center min-h-page-skeleton">
      <PhantomSkeleton>
        <SettingsForm settings={placeholderSettings} />
      </PhantomSkeleton>
    </div>
  );
}
