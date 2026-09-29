import { type ColumnDef, type Row } from "@tanstack/react-table";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ProgramChairFacultyIdentity } from "@/modules/dashboard/components/program-chair-faculty-identity";
import { ProgramChairSubmissionProgress } from "@/modules/dashboard/components/program-chair-submission-progress";
import { RoleSelect } from "./role-select";
import { ROLES, ROLE_LABELS, type Role } from "@/shared/constants/roles";
import type { FacultyMember } from "@/shared/types/faculty";
import Link from "next/link";

function FacultyCourses({
  assignedCourses,
  hiddenCourseCount,
}: Pick<FacultyMember, "assignedCourses" | "hiddenCourseCount">) {
  return (
    <div className="flex max-w-48 flex-wrap gap-1.5">
      {assignedCourses.map((course) => (
        <Badge
          key={course}
          variant="muted"
        >
          {course}
        </Badge>
      ))}
      {hiddenCourseCount ? (
        <Badge variant="muted">
          +{hiddenCourseCount} more
        </Badge>
      ) : null}
    </div>
  );
}

function FacultyRoleCell({
  row,
  canManage,
}: {
  row: Row<FacultyMember>;
  canManage: boolean;
}) {
  const role = row.original.role;
  // Admin accounts are managed from the admin users table, and a program chair
  // gets no editing affordance at all: both cases render a read-only badge.
  if (role === ROLES.ADMIN || !canManage) {
    return (
      <Badge variant="muted">
        {ROLE_LABELS[role as Role] ?? role}
      </Badge>
    );
  }
  return <RoleSelect userId={row.original.id} currentRole={role} />;
}

function FacultyProgramCell({ row }: { row: Row<FacultyMember> }) {
  const { programId, role } = row.original;
  // programId is the admin-assigned oversight program, which only Program
  // Chairs and Dean Staff have; instructors take their program from the
  // curricula their courses sit in, so there is nothing to show here.
  if (role !== ROLES.PC && role !== ROLES.STAFF) {
    return <span className="text-sm text-muted-foreground">—</span>;
  }
  return <Badge variant="muted">{programId ?? "—"}</Badge>;
}

/** queuePath: role-appropriate syllabi landing page the "View Syllabi"
 * action and row links point to (PC review queue or dean staff print queue).
 * canManage: dean staff mirror the admin users table's inline role editing;
 * program chairs get a read-only role badge. Dean staff are program-agnostic,
 * so the Program column renders only for program-chair viewers — assignment
 * itself lives in the admin users table. */
export function createFacultyColumns(
  queuePath: string,
  { canManage }: { canManage: boolean },
): ColumnDef<FacultyMember>[] {
  const programColumn: ColumnDef<FacultyMember> = {
    id: "program",
    header: "Program",
    cell: ({ row }) => <FacultyProgramCell row={row} />,
  };

  return [
    {
      id: "facultyMember",
      header: "Faculty Member",
      cell: ({ row }) => (
        <ProgramChairFacultyIdentity
          initials={row.original.initials}
          name={row.original.name}
          secondaryText={row.original.email}
          image={row.original.image}
          avatarClassName="size-11 border border-border/60 bg-muted/60"
          nameClassName="font-semibold"
        />
      ),
    },
    {
      accessorKey: "role",
      header: "Role",
      cell: ({ row }) => <FacultyRoleCell row={row} canManage={canManage} />,
    },
    ...(canManage ? [] : [programColumn]),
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
              href={`${queuePath}?faculty=${encodeURIComponent(row.original.name)}`}
            >
              View Syllabi
            </Link>
          </Button>
        </div>
      ),
    },
  ];
}
