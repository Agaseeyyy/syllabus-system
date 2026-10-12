import type { Metadata } from "next";
import { Suspense } from "react";
import { SyllabusStandardsPanel } from "@/modules/settings/components/syllabus-standards-panel";

import { getSettings } from "@/modules/settings/data/get-settings";
import { getAiConfig } from "@/modules/admin/data/get-ai-config";
import { SettingsForm } from "@/modules/settings/components/settings-form";
import { SettingsAiPanel } from "@/modules/settings/components/settings-ai-panel";
import { RuntimeEnvironmentCard } from "@/modules/settings/components/runtime-environment-card";

export const metadata: Metadata = {
  title: "Settings",
  description: "Configure system-wide academic settings",
};

export default async function SettingsPage(props: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const searchParams = props.searchParams ? await props.searchParams : {};
  const [settingsRes, aiRes] = await Promise.all([
    getSettings(),
    getAiConfig(),
  ]);

  if (!settingsRes.ok) {
    return (
      <div className="flex flex-1 items-center justify-center min-h-100">
        <p className="text-sm text-muted-foreground">{settingsRes.error}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-page flex-1 flex-col gap-6 p-4 lg:p-6 bg-muted/40">
        <SettingsForm
          settings={settingsRes.data}
          initialTab={searchParams.tab}
          aiPanel={
            <SettingsAiPanel
              aiConfig={aiRes.ok ? aiRes.data : null}
              isAdmin={false}
            />
          }
          runtimePanel={<RuntimeEnvironmentCard />}
          standardsPanel={<Suspense fallback={<p className="text-sm text-muted-foreground">Loading program standards…</p>}><SyllabusStandardsPanel /></Suspense>}
        />
      </div>
    </div>
  );
}
