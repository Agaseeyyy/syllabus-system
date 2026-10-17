"use client";

import { useEffect, useState } from "react";
import { Search, Plus, Trash2, Users } from "lucide-react";
import Link from "next/link";

import { Button } from "@/shared/components/ui/button";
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
import type { InstructorSyllabusStatus } from "@/modules/syllabus/types/instructor-syllabus";
import type { CurriculumOption } from "@/modules/syllabus/types/curriculum";
import type { Template } from "@/shared/types/template";

type SyllabiDataTableToolbarProps = {
  onSearchChange: (value: string) => void;
  statusFilter: "all" | InstructorSyllabusStatus;
  onStatusChange: (value: string) => void;
  ayFilter: string;
  onAyFilterChange: (value: string) => void;
  academicYears: string[];
  mySyllabiOnly: boolean;
  onMySyllabiChange: () => void;
  rowSelectionCount: number;
  onBulkDeleteClick: () => void;
  currentPath: string;
  templates: Template[];
  curricula: CurriculumOption[];
};

export function SyllabiDataTableToolbar({
  onSearchChange,
  statusFilter,
  onStatusChange,
  ayFilter,
  onAyFilterChange,
  academicYears,
  mySyllabiOnly,
  onMySyllabiChange,
  rowSelectionCount,
  onBulkDeleteClick,
  currentPath,
  templates,
  curricula,
}: SyllabiDataTableToolbarProps) {
  return (
    <div>
      <DataViewToolbar
        start={
          <>
            <div className="w-full sm:w-auto sm:min-w-50 sm:max-w-xs flex-1">
              <InputGroup className="w-full">
                <InputGroupAddon>
                  <InputGroupText>
                    <Search />
                  </InputGroupText>
                </InputGroupAddon>
                <SyllabiSearchInput onSearchChange={onSearchChange} />
              </InputGroup>
            </div>

            <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:w-auto">
              <Select value={ayFilter} onValueChange={onAyFilterChange}>
                <SelectTrigger className="w-full sm:w-38.75">
                  <SelectValue placeholder="All A.Y." />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All A.Y.</SelectItem>
                    {academicYears.map((ay) => (
                      <SelectItem key={ay} value={ay}>
                        AY {ay}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={onStatusChange}>
                <SelectTrigger className="w-full sm:w-37">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="PENDING">Pending Review</SelectItem>
                    <SelectItem value="APPROVED">Approved</SelectItem>
                    <SelectItem value="REVISION">Revision Needed</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <Button
              type="button"
              variant={mySyllabiOnly ? "accent-ghost" : "outline"}
              onClick={onMySyllabiChange}
              aria-pressed={mySyllabiOnly}
              title="Show only syllabi you created"
              className="w-full sm:w-auto"
            >
              <Users data-icon="inline-start" /> My syllabi
            </Button>
          </>
        }
        end={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            {rowSelectionCount > 0 && (
              <Button
                variant="destructive"
                onClick={onBulkDeleteClick}
                className="w-full sm:w-auto"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Delete Selected ({rowSelectionCount})
              </Button>
            )}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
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
                curricula={curricula}
              />
              <ReviseFromRepositoryDialog
                triggerLabel="Revise from Repository"
                variant="outline"
                className="w-full sm:w-auto"
                templates={templates}
              />
            </div>
          </div>
        }
      />
    </div>
  );
}

function SyllabiSearchInput({ onSearchChange }: {
  onSearchChange: (value: string) => void;
}) {
  const [search, setSearch] = useState("");

  // Keep keystrokes local so table rows and dialogs do not render while typing.
  useEffect(() => {
    const timer = setTimeout(() => onSearchChange(search), 250);
    return () => clearTimeout(timer);
  }, [search, onSearchChange]);

  return (
    <InputGroupInput
      className="w-full"
      placeholder="Search by code or title..."
      value={search}
      onChange={(event) => setSearch(event.target.value)}
    />
  );
}
