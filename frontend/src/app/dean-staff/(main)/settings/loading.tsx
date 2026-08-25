import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { SettingsForm } from "@/modules/settings/components/settings-form";

const placeholderSettings = {
  id: "loading",
  academicYear: "2025-2026",
  semester: "1st Semester",
  termWeeks: 18,
  updatedAt: new Date().toISOString(),
};

export default function SettingsLoading() {
  return (
    <div className="flex items-center justify-center min-h-[calc(100vh-8rem)]">
      <PhantomSkeleton>
        <SettingsForm settings={placeholderSettings} />
      </PhantomSkeleton>
    </div>
  );
}
