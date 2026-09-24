"use client";

import { MessageSquarePlusIcon } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";

import { getEditableSections } from "@/modules/syllabus/utils/syllabus-sections";
import { isCourseMetadataLikeVariable } from "@/modules/syllabus/utils/course-metadata";
import { toSafeHeaderCase } from "@/shared/utils/utils";
import type {
  SyllabusContents,
  SyllabusDraft,
  SyllabusLoopRow,
} from "@/modules/syllabus/types/syllabus";

function hasOpenComment(sectionId: string, openSectionPaths: Set<string>) {
  return openSectionPaths.has(sectionId);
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
  return (
    <Card
      id={`section-${sectionId}`}
      className={`flex flex-col gap-2 p-4 ${
        open ? "border-chart-3/40 bg-chart-3/5" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">{label}</h3>
          {open ? (
            <Badge
              variant="outline"
              className="border-chart-3/30 bg-chart-3/10 text-chart-3"
            >
              Comment
            </Badge>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => onComment(sectionId)}
        >
          <MessageSquarePlusIcon data-icon="inline-start" />
          Comment
        </Button>
      </div>
      {value.trim() ? (
        <p className="whitespace-pre-wrap text-sm text-foreground">{value}</p>
      ) : (
        <p className="text-sm italic text-muted-foreground">
          No content provided.
        </p>
      )}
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
  return (
    <Card
      id={`section-${sectionId}`}
      className={`flex flex-col gap-3 p-4 ${
        open ? "border-chart-3/40 bg-chart-3/5" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">{label}</h3>
          {open ? (
            <Badge
              variant="outline"
              className="border-chart-3/30 bg-chart-3/10 text-chart-3"
            >
              Comment
            </Badge>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => onComment(sectionId)}
        >
          <MessageSquarePlusIcon data-icon="inline-start" />
          Comment
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm italic text-muted-foreground">
          No rows provided.
        </p>
      ) : (
        <ol className="flex flex-col gap-2">
          {rows.map((row, index) => {
            const fields = Object.entries(row).filter(
              ([key]) => key !== "row_type" && key !== "children",
            );
            return (
              <li key={index} className="rounded-md border border-border bg-card/60 p-3">
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                  Row {index + 1}
                </p>
                <dl className="flex flex-col gap-1">
                  {fields.map(([key, raw]) => (
                    <div key={key} className="flex gap-2 text-sm">
                      <dt className="w-40 shrink-0 text-muted-foreground">
                        {toSafeHeaderCase(key)}
                      </dt>
                      <dd className="min-w-0 flex-1 text-foreground">
                        {typeof raw === "string" && raw.trim() ? raw : "N/A"}
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            );
          })}
        </ol>
      )}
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
  const sections = getEditableSections(syllabi.template.structure).filter(
    (section) => {
      if (section.kind !== "variable") return true;
      return !isCourseMetadataLikeVariable(section.id, {
        course: syllabi.course,
        academicYear: syllabi.academicYear,
        semester: syllabi.semester,
        yearLevel: syllabi.yearLevel,
      });
    },
  );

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
