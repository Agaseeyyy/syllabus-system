"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Info } from "lucide-react";
import { Input } from "@/shared/components/ui/input";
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
import { updateUserSiasCode } from "@/modules/admin/actions/update-user-sias-code.action";
import type { AdminUser } from "@/modules/admin/data/get-users";
import type { AdminProgram } from "./users-table";
import { ROLE_LABELS, ROLES, type Role } from "@/shared/constants/roles";
import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { getInitials } from "@/shared/utils/initials";
import { SortHeader } from "@/shared/components/data-display/sort-header";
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

function SiasCodeCell({ user }: { user: AdminUser }) {
  const [value, setValue] = useState(user.siasInstructorCode ?? "");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function save() {
    const code = value.trim();
    if (code === (user.siasInstructorCode ?? "")) return;
    startTransition(async () => {
      const result = await updateUserSiasCode(user.id, code);
      if (result.ok) {
        toast.success(
          code
            ? `SIAS code for ${user.name} set to ${code}.`
            : `Cleared the SIAS code for ${user.name}.`,
        );
      } else {
        toast.error(result.error);
        setValue(user.siasInstructorCode ?? "");
      }
      router.refresh();
    });
  }

  return (
    <Input
      value={value}
      disabled={isPending}
      placeholder="USER123"
      aria-label={`SIAS code for ${user.name}`}
      className="h-8 w-28"
      onChange={(event) => setValue(event.target.value.toUpperCase())}
      onBlur={save}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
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
      id: "siasCode",
      header: () => (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex cursor-help items-center gap-1 text-muted-foreground">
              SIAS code <Info className="size-3.5" />
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={6}>
            SIAS faculty code used to match this account to a period subject
            load. Leave empty if the account does not teach in SIAS.
          </TooltipContent>
        </Tooltip>
      ),
      cell: ({ row }) => <SiasCodeCell user={row.original} />,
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
                Admin-assigned program scope for Program Chairs.
              </TooltipContent>
            </Tooltip>
          }
        />
      ),
      cell: ({ row }) => {
        const user = row.original;
        // Only Program Chairs have a program scope; dean staff are roleless.
        if (user.role === ROLES.PC) {
          return <ProgramCell user={user} programs={programs} />;
        }
        return <span className="text-sm text-muted-foreground">—</span>;
      },
    },
  ];
}
