import { type ColumnDef, type Row } from "@tanstack/react-table";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ProgramChairFacultyIdentity } from "@/modules/dashboard/components/program-chair-faculty-identity";
import { ProgramChairSubmissionProgress } from "@/modules/dashboard/components/program-chair-submission-progress";
import { RoleSelect } from "./role-select";
import { ROLES, ROLE_LABELS } from "@/shared/constants/roles";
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

function FacultyRoleCell({ row }: { row: Row<FacultyMember> }) {
  const role = row.original.role;
  // Admin accounts are managed from the admin users table; non-admin
  // viewers get a read-only badge there.
  if (role === ROLES.ADMIN) {
    return (
      <Badge
        variant="outline"
        className="border-border/70 bg-muted/60 text-muted-foreground"
      >
        {ROLE_LABELS[role]}
      </Badge>
    );
  }
  return <RoleSelect userId={row.original.id} currentRole={role} />;
}

/** queuePath: role-appropriate syllabi landing page the "View Syllabi"
 * action and row links point to (PC review queue or dean-staff print queue). */
export function createFacultyColumns(
  queuePath: string,
): ColumnDef<FacultyMember>[] {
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
      cell: ({ row }) => <FacultyRoleCell row={row} />,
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
