"use client";

import Link from "next/link";

import { Tabs, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { buildQueueHref } from "@/shared/lib/queue-href";

type Props = {
  basePath: string;
  view: "current" | "history";
  /** Keep the current plan filter when switching tabs. */
  programId?: string;
  currentLabel?: string;
};

/**
 * Tab header shared by the admin Courses Load page and the PC Courses page.
 * Tabs are links so the server fetches only the active view.
 */
export function CourseLoadTabs({
  basePath,
  view,
  programId,
  currentLabel = "Current loads",
}: Props) {
  const program = programId ? { programId } : {};

  return (
    <Tabs value={view} onValueChange={() => undefined}>
      <TabsList variant="line">
        <TabsTrigger value="current" asChild>
          <Link href={buildQueueHref(basePath, program)}>{currentLabel}</Link>
        </TabsTrigger>
        <TabsTrigger value="history" asChild>
          <Link
            href={buildQueueHref(basePath, { ...program, view: "history" })}
          >
            History
          </Link>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
