import type { Metadata } from "next";

import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { FinalizationQueueNotes } from "@/modules/review/components/queue/finalization-queue-notes";
import { FinalizationQueueTable } from "@/modules/review/components/queue/finalization-queue-table";

export const metadata: Metadata = {
  title: "Print Queue | Dean's Staff",
  description:
    "Review PC-approved syllabi for format and standards alignment, then print and mark them checked.",
};

export default async function DeanStaffPrintQueuePage() {
  const result = await getPrintQueue();
  const items = result.ok ? result.data : [];

  return (
    <AppPageShell>
      <div className="flex flex-col gap-6">
        <FinalizationQueueTable items={items} />
        <FinalizationQueueNotes />
      </div>
    </AppPageShell>
  );
}
