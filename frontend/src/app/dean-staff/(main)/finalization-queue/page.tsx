import type { Metadata } from "next";

import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getFinalizationQueue } from "@/modules/review/data/get-finalization-queue";
import { FinalizationQueueNotes } from "@/modules/review/components/queue/finalization-queue-notes";
import { FinalizationQueueTable } from "@/modules/review/components/queue/finalization-queue-table";

export const metadata: Metadata = {
  title: "Finalization Queue | Dean's Staff",
  description:
    "Process PC-approved syllabi for final formatting and watermarking.",
};

export default async function DeanStaffFinalizationQueuePage() {
  const result = await getFinalizationQueue();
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
