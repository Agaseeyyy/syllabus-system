"use client";

import { ScrollArea } from "@/shared/components/ui/scroll-area";
import {
  nonEmptyValues,
  type LoopPreviewColumn,
} from "@/modules/syllabus/lib/helpers/ai-suggestion-preview";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import { PendingLoopList } from "./pending-loop-list";

export function PendingPreview({
  pending,
  loopPreviewColumns,
}: {
  pending: string | SyllabusLoopRow[];
  loopPreviewColumns?: LoopPreviewColumn[];
}) {
  if (typeof pending === "string") {
    return (
      <div className="overflow-hidden rounded-md border bg-background">
        <ScrollArea className="h-[min(12rem,42vh)] w-full">
          <pre className="min-w-0 whitespace-pre-wrap break-words p-3 pb-4 text-xs leading-relaxed">
            {pending || "(empty)"}
          </pre>
        </ScrollArea>
      </div>
    );
  }
  if (pending.length === 0) {
    return <p className="text-xs text-muted-foreground">No entries suggested.</p>;
  }
  const header =
    pending.length === 1
      ? "1 suggested entry"
      : `${pending.length} suggested entries`;
  const singleColumn =
    loopPreviewColumns?.length === 1 &&
    pending.every((row) => nonEmptyValues(row).length <= 1);
  return (
    <div className="overflow-hidden rounded-md border bg-background">
      <div className="border-b bg-muted/40 px-3 py-2">
        <p className="text-xs font-medium text-muted-foreground">{header}</p>
      </div>
      <ScrollArea className="h-[min(22rem,50vh)] w-full">
        <div className="p-3 pb-4 pe-2">
          <PendingLoopList
            rows={pending}
            loopPreviewColumns={loopPreviewColumns}
            singleColumn={singleColumn}
          />
        </div>
      </ScrollArea>
    </div>
  );
}
