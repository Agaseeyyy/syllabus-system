import { QUEUE_NOTES } from "@/modules/review/lib/constants";

import { StatCard } from "@/shared/components/data-display/stat-card";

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
