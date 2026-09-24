"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Info, ArrowUpDown } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { toast } from "sonner";
import { updateUserRole } from "@/modules/admin/actions/update-user-role.action";
import { updateUserProgram } from "@/modules/admin/actions/update-user-program.action";
import type { AdminUser } from "@/modules/admin/data/get-users";
import type { AdminProgram } from "@/modules/admin/data/get-programs";
import { ROLE_LABELS, ROLES, type Role } from "@/shared/constants/roles";
import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { getInitials } from "@/shared/utils/initials";
import { cn } from "@/shared/utils/utils";
import type { ColumnDef } from "@tanstack/react-table";

// Radix Select forbids an empty-string item value (it is reserved for clearing
// the selection), so the per-row "no program" option uses a sentinel that the
// backend never sees as a real id.
const NO_PROGRAM = "__none__";

// Sort columns the server accepts. `program` orders by `User.programId`, so
// ascending puts users with no program on top.
export type SortField = "name" | "email" | "role" | "program";

function RoleSelect({ user }: { user: AdminUser }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleRoleChange(role: string) {
    if (role === user.role) return;
    startTransition(async () => {
      const result = await updateUserRole(user.id, role);
      if (result.ok) {
        toast.success(`Updated role for ${user.name} to ${ROLE_LABELS[role as Role] ?? role}.`);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Select value={user.role} onValueChange={handleRoleChange} disabled={isPending}>
      <SelectTrigger size="sm" className="w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.values(ROLES).map((role) => (
          <SelectItem key={role} value={role}>
            {ROLE_LABELS[role]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ProgramCell({ user, programs }: { user: AdminUser; programs: AdminProgram[] }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  // A reviewer oversees exactly one program; the select swaps it rather than
  // adding to a list, and the sentinel stands in for "no program".
  const value = user.chairProgram?.id ?? NO_PROGRAM;

  function onChange(next: string) {
    const programId = next === NO_PROGRAM ? null : next;
    if ((user.chairProgram?.id ?? null) === programId) return;
    const program = programs.find((p) => p.id === programId);
    startTransition(async () => {
      const result = await updateUserProgram(user.id, programId);
      if (result.ok) {
        toast.success(
          programId
            ? `Assigned ${user.name} to ${program?.name ?? "program"}.`
            : `Removed ${user.name} from ${user.chairProgram?.name ?? "program"}.`,
        );
      } else {
        toast.error(result.error);
      }
      router.refresh();
    });
  }

  return (
    <Select value={value} onValueChange={onChange} disabled={isPending}>
      <SelectTrigger size="sm" className="w-28">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_PROGRAM}>Unassigned</SelectItem>
        {programs.map((program) => (
          <SelectItem key={program.id} value={program.id}>
            {program.id}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SortHeader({
  label,
  field,
  sort,
  onSort,
  icon,
}: {
  label: string;
  field: SortField;
  sort?: string;
  onSort: (field: SortField) => void;
  icon?: React.ReactNode;
}) {
  const active = sort?.startsWith(`${field}:`);
  const direction = active ? sort?.split(":")[1] : undefined;
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className="inline-flex items-center gap-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase hover:text-foreground transition-colors"
      aria-label={`Sort by ${label}`}
    >
      <span className="inline-flex items-center gap-0.5">
        {label}
        {icon}
      </span>
      <ArrowUpDown
        className={cn("size-3.5", active ? "text-foreground" : "text-muted-foreground/60")}
      />
      {active ? (
        <span className="sr-only">
          {direction === "asc" ? "sorted ascending" : "sorted descending"}
        </span>
      ) : null}
    </button>
  );
}

export function makeColumns({
  programs,
  sort,
  onSort,
}: {
  programs: AdminProgram[];
  sort?: string;
  onSort: (field: SortField) => void;
}): ColumnDef<AdminUser>[] {
  return [
    {
      accessorKey: "name",
      header: () => <SortHeader label="Name" field="name" sort={sort} onSort={onSort} />,
      cell: ({ row }) => (
        <div className="flex items-center gap-2.5">
          <PersonAvatar
            initials={getInitials(row.original.name)}
            title={row.original.name}
            src={row.original.image}
            name={row.original.name}
            className="size-8 shrink-0"
            fallbackClassName="bg-muted text-xs font-semibold text-muted-foreground"
          />
          <span className="font-medium text-sm text-foreground">{row.getValue("name")}</span>
        </div>
      ),
    },
    {
      accessorKey: "email",
      header: () => <SortHeader label="Email" field="email" sort={sort} onSort={onSort} />,
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">{row.getValue("email")}</span>
      ),
    },
    {
      id: "role",
      header: () => <SortHeader label="Role" field="role" sort={sort} onSort={onSort} />,
      cell: ({ row }) => <RoleSelect user={row.original} />,
    },
    {
      id: "program",
      header: () => (
        <SortHeader
          label="Program"
          field="program"
          sort={sort}
          onSort={onSort}
          icon={
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex cursor-help text-muted-foreground">
                  <Info className="size-3.5" />
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={6}>
                Admin-assigned program scope for Program Chair and Dean Staff.
              </TooltipContent>
            </Tooltip>
          }
        />
      ),
      cell: ({ row }) => {
        const user = row.original;
        if (user.role === "PC" || user.role === "STAFF") {
          return <ProgramCell user={user} programs={programs} />;
        }
        return <span className="text-sm text-muted-foreground">—</span>;
      },
    },
  ];
}
