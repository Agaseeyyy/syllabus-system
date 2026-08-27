"use client";

import type { ReactNode } from "react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { StructureConfigPanel } from "./structure-config-panel";
import { TemplateFontProvider } from "@/modules/syllabus/components/editor/template-font-context";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";

const placeholderStructure: TemplateStructure = {
  variables: [
    { name: "course_title", label: "Course Title", locked: false },
    { name: "course_code", label: "Course Code", locked: false },
    { name: "units", label: "Credit Units", locked: false },
    { name: "prerequisites", label: "Prerequisites", locked: false },
    { name: "prepared_by", label: "Prepared By", locked: false },
    { name: "approved_by", label: "Approved By", locked: false },
  ],
  loops: [
    {
      name: "learning_plan",
      label: "Teaching-Learning Matrix",
      fields: [
        { name: "week", label: "Week", locked: false },
        { name: "topic", label: "Topic", locked: false },
      ],
    },
  ],
};

const placeholderLocked: LockedFieldsState = {
  course_title: "Introduction to Computing",
  course_code: "IT 101",
  units: "3",
  prerequisites: "None",
  prepared_by: "Faculty Member",
  approved_by: "Department Chair",
};

export function TemplateSheetLoadingState({
  title = "Analyzing Template Structure",
  variant = "fetch",
}: {
  title?: string;
  variant?: "fetch" | "ai";
}) {
  if (variant === "fetch") {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <PhantomSkeleton>
          <TemplateFontProvider templateId="placeholder">
            <StructureConfigPanel
              structure={placeholderStructure}
              lockedFields={placeholderLocked}
              defaultFields={placeholderLocked}
              className="flex-1 min-h-0 pointer-events-none select-none"
            />
          </TemplateFontProvider>
        </PhantomSkeleton>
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
