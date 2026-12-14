"use client";

import { MessageSquarePlusIcon } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";

import { getEditableSections } from "@/modules/syllabus/utils/syllabus-sections";
import { isCourseMetadataLikeVariable } from "@/modules/syllabus/utils/course-metadata";
import { cleanHtmlForDisplay } from "@/shared/utils/rich-text";
import { withAnnotationPaletteClasses } from "@syllabus-system/shared";
import { useAnnotationDimensions } from "@/shared/components/forms/annotation-dimensions-context";
import { toSafeHeaderCase } from "@/shared/utils/utils";
import type {
  SyllabusContents,
  SyllabusDraft,
  SyllabusLoopRow,
} from "@/modules/syllabus/types/syllabus";

function hasOpenComment(sectionId: string, openSectionPaths: Set<string>) {
  return openSectionPaths.has(sectionId);
}

function SectionHeader({
  sectionId,
  label,
  open,
  onComment,
}: {
  sectionId: string;
  label: string;
  open: boolean;
  onComment: (sectionPath: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-foreground">{label}</h3>
        {open ? (
          <Badge variant="outline" tint="chart-3">
            Comment
          </Badge>
        ) : null}
      </div>
      <Button variant="quiet" size="sm" onClick={() => onComment(sectionId)}>
        <MessageSquarePlusIcon data-icon="inline-start" />
        Comment
      </Button>
    </div>
  );
}

function VariableSection({
  sectionId,
  label,
  value,
  open,
  onComment,
}: {
  sectionId: string;
  label: string;
  value: string;
  open: boolean;
  onComment: (sectionPath: string) => void;
}) {
  const annotationDimensions = useAnnotationDimensions();
  const html = withAnnotationPaletteClasses(cleanHtmlForDisplay(value), annotationDimensions);
  return (
    <Card id={`section-${sectionId}`}>
      <div className="flex flex-col gap-2 px-4">
        <SectionHeader sectionId={sectionId} label={label} open={open} onComment={onComment} />
        {html ? (
          <div
            className="text-sm text-foreground"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <p className="text-sm italic text-muted-foreground">No content provided.</p>
        )}
      </div>
    </Card>
  );
}

function LoopSection({
  sectionId,
  label,
  rows,
  open,
  onComment,
}: {
  sectionId: string;
  label: string;
  rows: SyllabusLoopRow[];
  open: boolean;
  onComment: (sectionPath: string) => void;
}) {
  const annotationDimensions = useAnnotationDimensions();
  return (
    <Card id={`section-${sectionId}`}>
      <div className="flex flex-col gap-3 px-4">
        <SectionHeader sectionId={sectionId} label={label} open={open} onComment={onComment} />

        {rows.length === 0 ? (
          <p className="text-sm italic text-muted-foreground">No rows provided.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {rows.map((row, index) => {
              const fields = Object.entries(row).filter(
                ([key]) => key !== "row_type" && key !== "children",
              );
              return (
                <li key={index} className="rounded-md border border-border bg-card/60 p-3">
                  <p className="mb-1.5 text-xs font-medium text-muted-foreground">Row {index + 1}</p>
                  <dl className="flex flex-col gap-1">
                    {fields.map(([key, raw]) => {
                      const html = typeof raw === "string"
                        ? withAnnotationPaletteClasses(cleanHtmlForDisplay(raw), annotationDimensions)
                        : "";
                      return (
                      <div key={key} className="flex gap-2 text-sm">
                        <dt className="w-40 shrink-0 text-muted-foreground">
                          {toSafeHeaderCase(key)}
                        </dt>
                        <dd className="min-w-0 flex-1 text-foreground">
                          {html ? (
                            <span dangerouslySetInnerHTML={{ __html: html }} />
                          ) : (
                            "N/A"
                          )}
                        </dd>
                      </div>
                      );
                    })}
                  </dl>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Card>
  );
}

export function SyllabusDocumentRenderer({
  syllabi,
  openSectionPaths,
  onComment,
}: {
  syllabi: SyllabusDraft;
  openSectionPaths: Set<string>;
  onComment: (sectionPath: string) => void;
}) {
  const contents = syllabi.contents as SyllabusContents;
  const sections = getEditableSections(syllabi.template.structure).filter((section) => {
    if (section.kind !== "variable") return true;
    return !isCourseMetadataLikeVariable(section.id, {
      course: syllabi.course,
      academicYear: syllabi.academicYear,
      semester: syllabi.semester,
      yearLevel: syllabi.yearLevel,
    });
  });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6">
      {sections.map((section) => {
        const open = hasOpenComment(section.id, openSectionPaths);
        if (section.kind === "variable") {
          return (
            <VariableSection
              key={section.id}
              sectionId={section.id}
              label={section.label}
              value={String(contents[section.id] ?? "")}
              open={open}
              onComment={onComment}
            />
          );
        }
        const rows = Array.isArray(contents[section.id])
          ? (contents[section.id] as SyllabusLoopRow[])
          : [];
        return (
          <LoopSection
            key={section.id}
            sectionId={section.id}
            label={section.label}
            rows={rows}
            open={open}
            onComment={onComment}
          />
        );
      })}
    </div>
  );
}
