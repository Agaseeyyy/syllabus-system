import type { ElementType } from "react";

import {
  BadgeInfo,
  Droplets,
  FolderSync,
} from "lucide-react";

import { StatCard } from "@/shared/components/data-display/stat-card";

type QueueNote = {
  title: string;
  description: string;
  icon: ElementType;
  cardClassName: string;
  iconClassName: string;
};

const QUEUE_NOTES: QueueNote[] = [
  {
    title: "Batch Formatting",
    description:
      "Select multiple rows to apply the college standard formatting template automatically.",
    icon: BadgeInfo,
    cardClassName: "border-primary/20 bg-primary/8",
    iconClassName: "text-primary",
  },
  {
    title: "Watermarking",
    description:
      'Final documents must be watermarked with "CSPC CONTROLLED COPY" before release.',
    icon: Droplets,
    cardClassName: "border-chart-3/20 bg-chart-3/8",
    iconClassName: "text-chart-3",
  },
  {
    title: "Repository Sync",
    description:
      "Released syllabi are automatically archived in the Accreditation Repository.",
    icon: FolderSync,
    cardClassName: "border-chart-2/20 bg-chart-2/8",
    iconClassName: "text-chart-2",
  },
];

export function FinalizationQueueNotes() {
  return (
    <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      {QUEUE_NOTES.map((note) => (
        <StatCard
          key={note.title}
          value={note.title}
          label={note.description}
          icon={note.icon}
          cardClassName={note.cardClassName}
          iconContainerClassName="size-10 rounded-lg bg-background/40"
          iconClassName={note.iconClassName}
          valueClassName="text-base leading-6 font-semibold text-foreground"
          labelClassName="mt-0.5 max-w-xs text-sm leading-6 whitespace-normal"
        />
      ))}
    </section>
  );
}
