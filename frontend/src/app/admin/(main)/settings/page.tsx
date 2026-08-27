import type { Metadata } from "next";

import { getSettings } from "@/modules/settings/data/get-settings";
import { SettingsForm } from "@/modules/settings/components/settings-form";

export const metadata: Metadata = {
  title: "Settings | Admin",
  description: "Configure system-wide academic settings",
};

export default async function AdminSettingsPage() {
  const result = await getSettings();

  if (!result.ok) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <p className="text-sm text-muted-foreground">{result.error}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-[calc(100vh-var(--header-height))] flex-1 flex-col gap-6 p-4 lg:p-6 bg-muted/40">
        <SettingsForm settings={result.data} />
      </div>
    </div>
  );
}
