import { TemplateDataTable } from "./components/TemplateDataTable";
import { AppPageShell } from "@/components/app-page-shell";

export const dynamic = "force-dynamic";

export default async function Page() {
  let templateData = [];
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates`,
      {
        cache: "no-store",
      },
    );
    if (!res.ok) throw new Error(`API error ${res.status}`);
    templateData = await res.json();
  } catch (err) {
    console.error("Error loading template data:", err);
  }
  return (
    <AppPageShell>
      <TemplateDataTable data={templateData} />
    </AppPageShell>
  );
}
