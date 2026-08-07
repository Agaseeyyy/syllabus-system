"use client";

import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { RichTextRenderer } from "@/shared/components/forms/rich-text-renderer";
import { isHtml } from "@/shared/utils/rich-text";
import {
  nonEmptyValues,
  type LoopPreviewColumn,
} from "@/modules/syllabus/utils/ai-suggestion-preview";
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
      <ScrollArea className="h-[min(12rem,42vh)] w-full">
        {isHtml(pending) ? (
          <RichTextRenderer value={pending} />
        ) : (
          <pre className="min-w-0 whitespace-pre-wrap break-words text-xs leading-relaxed">
            {pending || "(empty)"}
          </pre>
        )}
      </ScrollArea>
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
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-medium text-muted-foreground">{header}</p>
      <ScrollArea className="h-[min(22rem,50vh)] w-full">
        <PendingLoopList
          rows={pending}
          loopPreviewColumns={loopPreviewColumns}
          singleColumn={singleColumn}
        />
      </ScrollArea>
    </div>
  );
}
