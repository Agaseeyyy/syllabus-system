import type { Metadata } from "next";

import { getSettings } from "@/modules/settings/data/get-settings";
import { getAiConfig } from "@/modules/admin/data/get-ai-config";
import { requireUser } from "@/shared/lib/auth/require-user";
import { SettingsForm } from "@/modules/settings/components/settings-form";
import { SettingsAiPanel } from "@/modules/settings/components/settings-ai-panel";
import { RuntimeEnvironmentCard } from "@/modules/settings/components/runtime-environment-card";

export const metadata: Metadata = {
  title: "Settings | Admin",
  description: "Configure system-wide academic settings, AI providers, and governance",
};

export default async function AdminSettingsPage(props: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const searchParams = props.searchParams ? await props.searchParams : {};
  const [result, aiResult, session] = await Promise.all([
    getSettings(),
    getAiConfig(),
    requireUser(),
  ]);

  if (!result.ok) {
    return (
      <div className="flex flex-1 items-center justify-center min-h-[400px]">
        <p className="text-sm text-muted-foreground">{result.error}</p>
      </div>
    );
  }

  const isAdmin = session.user.role === "ADMIN";

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-[calc(100vh-var(--header-height))] flex-1 flex-col gap-6 p-4 lg:p-6 bg-muted/40">
        <SettingsForm
          settings={result.data}
          isAdmin={isAdmin}
          initialTab={searchParams.tab}
          aiPanel={
            <SettingsAiPanel
              aiConfig={aiResult.ok ? aiResult.data : null}
              isAdmin={isAdmin}
            />
          }
          runtimePanel={<RuntimeEnvironmentCard />}
        />
      </div>
    </div>
  );
}
