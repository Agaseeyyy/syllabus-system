import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { AnnotationDimensionsEditor } from "@/modules/settings/components/annotation-dimensions-editor";
import { ProgramSettingsTabs } from "@/modules/settings/components/program-settings-tabs";
import { SettingsPageShell } from "@/modules/settings/components/settings-page-shell";
import { SettingsSection } from "@/modules/settings/components/settings-section";
import { SignatoriesOutcomesSection } from "@/modules/settings/components/signatories-outcomes-section";
import { StandardsListsSection } from "@/modules/settings/components/standards-lists-section";
import { loadAnnotationSettings } from "@/modules/settings/actions/annotation-settings.action";
import { getSettings } from "@/modules/settings/data/get-settings";

export const metadata: Metadata = {
  title: "Settings",
  description: "Manage outcomes, linked indicators, and selection lists for your assigned program.",
};

function SectionFallback() {
  return (
    <div className="rounded-xl bg-card py-4 ring-1 ring-foreground/10">
      <div className="flex flex-col gap-3 px-4">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-3 w-full max-w-96" />
        <Skeleton className="h-28 w-full" />
      </div>
    </div>
  );
}

export default async function ProgramSettingsPage() {
  const settingsRes = await getSettings();
  if (!settingsRes.ok) {
    return (
      <div className="flex flex-1 items-center justify-center min-h-100">
        <p className="text-sm text-muted-foreground">{settingsRes.error}</p>
      </div>
    );
  }

  const annotationSettings = await loadAnnotationSettings();
  const settings = settingsRes.data;

  return (
    <SettingsPageShell>
      <ProgramSettingsTabs
        academicYear={settings.academicYear}
        semester={settings.semester}
        termWeeks={settings.termWeeks}
        standards={
          <Suspense fallback={<SectionFallback />}>
            <StandardsListsSection />
          </Suspense>
        }
        signatories={
          <Suspense fallback={<SectionFallback />}>
            <SignatoriesOutcomesSection />
          </Suspense>
        }
        highlights={
          annotationSettings.ok ? (
            <AnnotationDimensionsEditor
              programId={annotationSettings.data.programId}
              programName={annotationSettings.data.programName}
              initialDimensions={annotationSettings.data.dimensions}
              overflow={annotationSettings.data.overflow}
              droppedCount={annotationSettings.data.dropped}
            />
          ) : (
            <SettingsSection
              id="content-highlights-heading"
              title="Content highlights"
              description="Dimensions the AI may mark in program syllabi."
            >
              <p className="text-sm text-muted-foreground">{annotationSettings.error}</p>
            </SettingsSection>
          )
        }
      />
    </SettingsPageShell>
  );
}
