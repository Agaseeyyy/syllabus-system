"use client";

import { Search, Plus, Trash2 } from "lucide-react";
import Link from "next/link";

import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { CardTitle } from "@/shared/components/ui/card";
import { cn } from "@/shared/utils/utils";
import { ImportSyllabusDialog } from "@/modules/syllabus/components/import-syllabus-dialog";
import { ReviseFromRepositoryDialog } from "@/modules/syllabus/components/revise-from-repository-dialog";
import { DataViewToolbar } from "@/shared/components/data-display/data-view-toolbar";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import type { ProgramPlanOption } from "@/modules/syllabus/types/program-plan";
import type { SyllabiListState } from "@/modules/syllabus/types/syllabi-list";
import type { Template } from "@/shared/types/template";

type SyllabiDataTableToolbarProps = {
  query: SyllabiListState;
  counts: { mine: number; all: number };
  academicYears: string[];
  semesters: string[];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  buildHref: (overrides: Record<string, string | undefined>) => string;
  onStatusChange: (value: string) => void;
  onAyFilterChange: (value: string) => void;
  onSemesterChange: (value: string) => void;
  rowSelectionCount: number;
  onBulkDeleteClick: () => void;
  currentPath: string;
  templates: Template[];
  programPlans: ProgramPlanOption[];
};

export function SyllabiDataTableToolbar({
  query,
  counts,
  academicYears,
  semesters,
  searchQuery,
  onSearchChange,
  buildHref,
  onStatusChange,
  onAyFilterChange,
  onSemesterChange,
  rowSelectionCount,
  onBulkDeleteClick,
  currentPath,
  templates,
  programPlans,
}: SyllabiDataTableToolbarProps) {
  // Keep the effective setting visible even when no syllabus exists for it yet.
  const ayOptions =
    query.academicYear !== "all" && !academicYears.includes(query.academicYear)
      ? [query.academicYear, ...academicYears]
      : academicYears;
  const semesterOptions =
    query.semester !== "all" && !semesters.includes(query.semester)
      ? [query.semester, ...semesters]
      : semesters;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>
              {query.scope === "mine" ? "My Syllabi" : "All Syllabi"}
            </CardTitle>
            <Badge variant="outline" size="sm" tint="chart-1" semibold>
              {counts[query.scope]}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {query.scope === "mine"
              ? "Syllabi you created or are assigned to teach."
              : "Every syllabus across all faculty and programs."}{" "}
            <span className="font-medium text-foreground">
              {query.academicYear === "all"
                ? "All academic years"
                : `AY ${query.academicYear}`}
              {" · "}
              {query.semester === "all" ? "All semesters" : query.semester}
            </span>
          </p>
        </div>

        <div className="flex w-full flex-col items-stretch gap-2 sm:flex-row sm:items-center lg:w-auto">
          <Button asChild className="w-full sm:w-auto sm:order-last">
            <Link href={`${currentPath}/create-syllabus`}>
              <Plus data-icon="inline-start" />
              New Syllabus
            </Link>
          </Button>
          <ImportSyllabusDialog
            triggerLabel="Import from File"
            variant="outline"
            className="w-full sm:w-auto"
            templates={templates}
            programPlans={programPlans}
          />
          <ReviseFromRepositoryDialog
            triggerLabel="Revise from Repository"
            variant="outline"
            className="w-full sm:w-auto"
            templates={templates}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav
          aria-label="Syllabus scope"
          className="flex w-fit items-center gap-1 rounded-lg border border-border/70 bg-card/50 p-1"
        >
          <ScopeTab
            href={buildHref({ scope: "mine", page: undefined })}
            active={query.scope === "mine"}
            label="My Syllabi"
            count={counts.mine}
          />
          <ScopeTab
            href={buildHref({ scope: "all", page: undefined })}
            active={query.scope === "all"}
            label="All Syllabi"
            count={counts.all}
          />
        </nav>

        {rowSelectionCount > 0 ? (
          <Button variant="destructive" onClick={onBulkDeleteClick}>
            <Trash2 className="w-4 h-4 mr-2" />
            Delete Selected ({rowSelectionCount})
          </Button>
        ) : null}
      </div>

      <DataViewToolbar
        start={
          <>
            <InputGroup className="w-full sm:w-auto sm:min-w-50 sm:max-w-xs flex-1">
              <InputGroupAddon>
                <InputGroupText>
                  <Search />
                </InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                className="w-full"
                placeholder="Search by code or title..."
                aria-label="Search syllabi"
                value={searchQuery}
                onChange={(event) => onSearchChange(event.target.value)}
              />
            </InputGroup>

            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <Select value={query.academicYear} onValueChange={onAyFilterChange}>
                <SelectTrigger
                  aria-label="Filter by academic year"
                  className="w-full sm:w-40"
                >
                  <SelectValue placeholder="All A.Y." />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All academic years</SelectItem>
                    {ayOptions.map((ay) => (
                      <SelectItem key={ay} value={ay}>
                        AY {ay}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              <Select value={query.semester} onValueChange={onSemesterChange}>
                <SelectTrigger
                  aria-label="Filter by semester"
                  className="w-full sm:w-38"
                >
                  <SelectValue placeholder="All semesters" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All semesters</SelectItem>
                    {semesterOptions.map((semester) => (
                      <SelectItem key={semester} value={semester}>
                        {semester}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              <Select value={query.status} onValueChange={onStatusChange}>
                <SelectTrigger
                  aria-label="Filter by status"
                  className="col-span-2 w-full sm:w-37"
                >
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="PENDING">Pending Review</SelectItem>
                    <SelectItem value="APPROVED">Approved</SelectItem>
                    <SelectItem value="REVISION">Revision Needed</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </>
        }
      />
    </div>
  );
}

function ScopeTab({
  href,
  active,
  label,
  count,
}: {
  href: string;
  active: boolean;
  label: string;
  count: number;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
        active
          ? "bg-primary text-primary-foreground"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {label}
      <span className="ml-1.5 text-xs opacity-70">{count}</span>
    </Link>
  );
}
