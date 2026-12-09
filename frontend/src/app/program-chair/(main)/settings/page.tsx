import { Suspense } from "react";
import type { Metadata } from "next";
import { SyllabusStandardsPanel } from "@/modules/settings/components/syllabus-standards-panel";
import { SettingsForm } from "@/modules/settings/components/settings-form";
import { getSettings } from "@/modules/settings/data/get-settings";
import { loadAnnotationSettings } from "@/modules/settings/actions/annotation-settings.action";
import { AnnotationDimensionsEditor } from "@/modules/settings/components/annotation-dimensions-editor";

export const metadata: Metadata = {
  title: "Settings",
  description: "Manage outcomes, linked indicators, and selection lists for your assigned program.",
};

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

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-page flex-1 flex-col gap-6 p-4 lg:p-6 bg-muted/40">
        <SettingsForm
          settings={settingsRes.data}
          isProgramChair
          standardsOnly
          standardsPanel={
            <Suspense fallback={<p className="text-sm text-muted-foreground">Loading program standards…</p>}>
              <SyllabusStandardsPanel />
            </Suspense>
          }
        />
        {annotationSettings.ok ? (
          <AnnotationDimensionsEditor
            programId={annotationSettings.data.programId}
            programName={annotationSettings.data.programName}
            initialDimensions={annotationSettings.data.dimensions}
            overflow={annotationSettings.data.overflow}
            droppedCount={annotationSettings.data.dropped}
          />
        ) : (
          <p className="text-sm text-muted-foreground">{annotationSettings.error}</p>
        )}
      </div>
    </div>
  );
}
