"use client";

import type { ReactNode } from "react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/components/ui/empty";

import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";

export function TemplateSheetLoadingState({ title = "Analyzing Template Structure" }: { title?: string }) {
  return (
    <div className="flex min-h-[420px] flex-1 items-center justify-center p-8">
      <ProcessingStepProgress
        title={title}
        subtitle="Extracting semantic structure and configuring editable fields"
        steps={[
          {
            label: "Extracting template elements",
            description: "Opening template document and reading paragraphs, tables, and styles",
          },
          {
            label: "Analyzing variables and tables",
            description: "Detecting placeholders, repeatable table loops, and section boundaries",
          },
          {
            label: "AI semantic classification",
            description: "Categorizing fields into user inputs vs. locked system metadata",
          },
          {
            label: "Building configuration workspace",
            description: "Preparing live editable structure panel and preview pane",
          },
        ]}
        stepIntervals={[2500, 3500, 5000, 7000]}
        className="w-full max-w-xl shadow-xs border-border"
      />
    </div>
  );
}

export function TemplateSheetEmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <Empty className="min-h-48 border border-dashed border-border bg-muted/30">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function TemplateSheetBody({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col px-4">{children}</div>
  );
}
