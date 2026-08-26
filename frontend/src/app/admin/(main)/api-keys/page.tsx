import type { Metadata } from "next";

import { getAiConfig } from "@/modules/admin/data/get-ai-config";
import { AiConfigForm } from "@/modules/admin/components/ai-config-form";

export const metadata: Metadata = {
  title: "AI & API Keys | Admin",
  description: "Manage the LLM provider, model, API key, and monitor credits",
};

export default async function AdminApiKeysPage() {
  const result = await getAiConfig();

  if (!result.ok) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <p className="text-sm text-muted-foreground">{result.error}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-[calc(100vh-var(--header-height))] flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <AiConfigForm config={result.data} />
      </div>
    </div>
  );
}
