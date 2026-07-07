"use client";

import { useState } from "react";
import { type ColumnDef } from "@tanstack/react-table";
import { motion } from "motion/react";
import { IconArrowsSort, IconFilter, IconSearch } from "@tabler/icons-react";
import { DownloadIcon } from "lucide-react";

import { cardItem, staggerContainer } from "@/shared/lib/animations";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { DataTable } from "@/shared/components/data-display/data-table";
import { ProgramChairFacultyIdentity } from "@/shared/components/misc/program-chair-faculty-identity";
import { ProgramChairSubmissionProgress } from "@/shared/components/misc/program-chair-submission-progress";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";

import { FACULTY_MEMBERS, type FacultyMember } from "@/modules/dashboard/lib/constants/faculty-management";

function FacultyCourses({
  assignedCourses,
  hiddenCourseCount,
}: Pick<FacultyMember, "assignedCourses" | "hiddenCourseCount">) {
  return (
    <div className="flex max-w-48 flex-wrap gap-1.5">
      {assignedCourses.map((course) => (
        <Badge
          key={course}
          variant="outline"
          className="border-border/70 bg-muted/60 text-muted-foreground"
        >
          {course}
        </Badge>
      ))}
      {hiddenCourseCount ? (
        <Badge
          variant="outline"
          className="border-border/70 bg-muted/40 text-muted-foreground"
        >
          +{hiddenCourseCount} more
        </Badge>
      ) : null}
    </div>
  );
}

export function FacultyManagementView() {
  const [search, setSearch] = useState("");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 5,
  });

  const filteredFaculty = FACULTY_MEMBERS.filter((member) => {
    const query = search.trim().toLowerCase();
    if (!query) return true;

    return (
      member.name.toLowerCase().includes(query) ||
      member.email.toLowerCase().includes(query) ||
      member.role.toLowerCase().includes(query) ||
      member.assignedCourses.some((course) =>
        course.toLowerCase().includes(query),
      )
    );
  });

  const columns: ColumnDef<FacultyMember>[] = [
    {
      id: "facultyMember",
      header: "Faculty Member",
      cell: ({ row }) => (
        <ProgramChairFacultyIdentity
          initials={row.original.initials}
          name={row.original.name}
          secondaryText={row.original.email}
          avatarClassName="size-11 border border-border/60 bg-muted/60"
          nameClassName="font-semibold"
        />
      ),
    },
    {
      accessorKey: "role",
      header: "Role",
      cell: ({ row }) => (
        <p className="max-w-32 whitespace-normal text-sm font-medium text-foreground">
          {row.original.role}
        </p>
      ),
    },
    {
      id: "assignedCourses",
      header: "Assigned Courses",
      cell: ({ row }) => (
        <FacultyCourses
          assignedCourses={row.original.assignedCourses}
          hiddenCourseCount={row.original.hiddenCourseCount}
        />
      ),
    },
    {
      id: "overallProgress",
      header: "Overall Progress",
      cell: ({ row }) => (
        <ProgramChairSubmissionProgress
          completed={row.original.completedCourses}
          total={row.original.totalCourses}
          percentage={row.original.progress}
        />
      ),
    },
    {
      id: "action",
      header: () => <span className="flex justify-end pr-2">Action</span>,
      cell: () => (
        <div className="flex justify-end">
          <Button variant="outline">View Syllabi</Button>
        </div>
      ),
    },
  ];

  function handleSearch(value: string) {
    setSearch(value);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }

  const toolbar = (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
    >
      <motion.div
        variants={cardItem}
        className="flex flex-col gap-3 lg:flex-row lg:items-center"
      >
        <div className="flex items-center gap-3">
          <p className="text-base font-semibold text-foreground">
            Faculty List
          </p>
          <Button variant="ghost" size="icon" aria-label="Filter faculty list">
            <IconFilter />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Sort faculty list">
            <IconArrowsSort />
          </Button>
        </div>
        <InputGroup className="w-full lg:w-72">
          <InputGroupAddon>
            <InputGroupText>
              <IconSearch />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Search faculty..."
            aria-label="Search faculty"
            value={search}
            onChange={(event) => handleSearch(event.target.value)}
          />
        </InputGroup>
      </motion.div>

      <motion.div variants={cardItem}>
        <Button>
          <DownloadIcon data-icon="inline-start" />
          Export Faculty Report
        </Button>
      </motion.div>
    </motion.div>
  );

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="flex flex-col gap-4"
    >
      <motion.div variants={cardItem}>
        <DataTableCard headerContent={toolbar}>
          <DataTable
            columns={columns}
            data={filteredFaculty}
            pageSize={5}
            pagination={pagination}
            onPaginationChange={setPagination}
            emptyLabel="No faculty members found."
            paginationLabel={(start, end, total) =>
              `Showing ${start} to ${end} of ${total} faculty`
            }
            animateRows
          />
        </DataTableCard>
      </motion.div>
    </motion.div>
  );
}
