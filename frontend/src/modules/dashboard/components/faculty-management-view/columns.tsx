import { type ColumnDef } from "@tanstack/react-table";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ProgramChairFacultyIdentity } from "@/modules/dashboard/components/program-chair-faculty-identity";
import { ProgramChairSubmissionProgress } from "@/modules/dashboard/components/program-chair-submission-progress";
import { RoleSelect } from "./role-select";
import { ROLES, ROLE_LABELS } from "@/shared/constants/roles";
import type { FacultyMember } from "@/shared/types/faculty";
import type { Row } from "@tanstack/react-table";
import Link from "next/link";

function FacultyRoleCell({
  row,
  viewerRole,
}: {
  row: Row<FacultyMember>;
  viewerRole?: string;
}) {
  const role = row.original.role;
  // Only program chairs (and admins) may change roles, and only for
  // accounts below their own level. Everyone else sees a read-only badge.
  if (
    (viewerRole === ROLES.PC || viewerRole === ROLES.ADMIN) &&
    role !== ROLES.ADMIN
  ) {
    return (
      <RoleSelect
        userId={row.original.id}
        currentRole={role}
        viewerRole={viewerRole ?? ROLES.PC}
      />
    );
  }
  return (
    <Badge
      variant="outline"
      className="border-border/70 bg-muted/60 text-muted-foreground"
    >
      {ROLE_LABELS[role as keyof typeof ROLE_LABELS] ?? role}
    </Badge>
  );
}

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

export const columns: ColumnDef<FacultyMember>[] = [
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
        cell: ({ row, table }) => (
          <FacultyRoleCell
            row={row}
            viewerRole={table.options.meta?.viewerRole as string | undefined}
          />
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
    cell: ({ row }) => (
      <div className="flex justify-end">
        <Button variant="outline" asChild>
          <Link
            href={`/program-chair/review-queue?faculty=${encodeURIComponent(row.original.name)}`}
          >
            View Syllabi
          </Link>
        </Button>
      </div>
    ),
  },
];
