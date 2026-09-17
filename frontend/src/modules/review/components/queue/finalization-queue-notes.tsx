import { CheckCircle2, FileCheck, Printer } from "lucide-react";

import { StatCard } from "@/shared/components/data-display/stat-card";

export function FinalizationQueueNotes() {
  return (
    <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <StatCard
        value="Format & Standards Check"
        label="Review margins, font, signatories, and alignment with the college's vision, mission, goals, and course catalogue."
        icon={FileCheck}
        cardClassName="border-primary/20 bg-primary/8"
        iconContainerClassName="size-10 rounded-lg bg-background/40"
        iconClassName="text-primary"
        valueClassName="text-base leading-6 font-semibold text-foreground"
        labelClassName="mt-0.5 max-w-xs text-sm leading-6 whitespace-normal"
      />
      <StatCard
        value="Print"
        label="Print the reviewed syllabus from the workspace via the browser."
        icon={Printer}
        cardClassName="border-chart-3/20 bg-chart-3/8"
        iconContainerClassName="size-10 rounded-lg bg-background/40"
        iconClassName="text-chart-3"
        valueClassName="text-base leading-6 font-semibold text-foreground"
        labelClassName="mt-0.5 max-w-xs text-sm leading-6 whitespace-normal"
      />
      <StatCard
        value="Format & Print Checked"
        label="Marking a syllabus checked confirms it meets formatting and printing standards."
        icon={CheckCircle2}
        cardClassName="border-chart-2/20 bg-chart-2/8"
        iconContainerClassName="size-10 rounded-lg bg-background/40"
        iconClassName="text-chart-2"
        valueClassName="text-base leading-6 font-semibold text-foreground"
        labelClassName="mt-0.5 max-w-xs text-sm leading-6 whitespace-normal"
      />
    </section>
  );
}
