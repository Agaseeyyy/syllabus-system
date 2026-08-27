"use client";

import type { ReactNode } from "react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { Loader2 } from "lucide-react";

import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";

export function TemplateSheetLoadingState({
  title = "Analyzing Template Structure",
  variant = "fetch",
}: {
  title?: string;
  variant?: "fetch" | "ai";
}) {
  if (variant === "fetch") {
    return (
      <div className="flex min-h-64 flex-1 items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="size-6 animate-spin text-primary" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">
              Loading template configuration
            </p>
            <p className="text-xs text-muted-foreground">
              Retrieving template structure and locked fields...
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-64 flex-1 items-center justify-center p-4">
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
        className="w-full max-w-lg"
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
