"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { Copy, Info, Mail, Shield } from "lucide-react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/shared/components/ui/context-menu";
import { toast } from "sonner";
import { updateUserRole } from "@/modules/admin/actions/update-user-role.action";
import { updateUserProgram } from "@/modules/admin/actions/update-user-program.action";
import type { AdminUser } from "@/modules/admin/data/get-users";
import type { AdminProgram } from "@/modules/admin/data/get-programs";
import { ROLE_LABELS, ROLES, type Role } from "@/shared/constants/roles";
import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { getInitials } from "@/shared/utils/initials";
import type { ColumnDef } from "@tanstack/react-table";

// Radix Select forbids an empty-string item value (it is reserved for clearing
// the selection), so the explicit "no program" option uses this sentinel.
const NO_PROGRAM = "__none__";

function RoleSelect({ user }: { user: AdminUser }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleRoleChange(role: string) {
    if (role === user.role) return;
    startTransition(async () => {
      const result = await updateUserRole(user.id, role);
      if (result.ok) {
        toast.success(
          `Updated role for ${user.name} to ${ROLE_LABELS[role as Role] ?? role}.`,
        );
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Select
      value={user.role}
      onValueChange={handleRoleChange}
      disabled={isPending}
    >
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

function ProgramSelect({
  user,
  programs,
}: {
  user: AdminUser;
  programs: AdminProgram[];
}) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleProgramChange(value: string) {
    const nextProgramId = value === NO_PROGRAM ? null : value;
    if (nextProgramId === (user.chairProgram?.id ?? null)) return;
    startTransition(async () => {
      const result = await updateUserProgram(user.id, nextProgramId);
      if (result.ok) {
        if (nextProgramId) {
          const program = programs.find((p) => p.id === nextProgramId);
          toast.success(
            `Assigned ${user.name} to ${program?.name ?? "program"}.`,
          );
        } else {
          toast.success(`Removed program assignment from ${user.name}.`);
        }
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Select
      value={user.chairProgram?.id ?? NO_PROGRAM}
      onValueChange={handleProgramChange}
      disabled={isPending}
    >
      <SelectTrigger size="sm" className="w-44">
        <SelectValue placeholder="No program" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_PROGRAM}>No program</SelectItem>
        {programs.map((program) => (
          <SelectItem key={program.id} value={program.id}>
            {program.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function makeColumns(programs: AdminProgram[]): ColumnDef<AdminUser>[] {
  return [
    {
      accessorKey: "name",
      header: "Name",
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
          <span className="font-medium text-sm text-foreground">
            {row.getValue("name")}
          </span>
        </div>
      ),
    },
    {
      accessorKey: "email",
      header: "Email",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.getValue("email")}
        </span>
      ),
    },
    {
      id: "role",
      header: () => <span>Role</span>,
      cell: ({ row }) => <RoleSelect user={row.original} />,
    },
    {
      id: "program",
      header: () => (
        <div className="flex items-center gap-1">
          <span>Program</span>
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
        </div>
      ),
      cell: ({ row }) => {
        const user = row.original;
        if (user.role === "PC" || user.role === "STAFF") {
          return <ProgramSelect user={user} programs={programs} />;
        }
        return <span className="text-sm text-muted-foreground">—</span>;
      },
    },
  ];
}

export function UsersTable({
  users,
  error,
  programs,
}: {
  users: AdminUser[];
  error?: string;
  programs: AdminProgram[];
}) {
  const [query, setQuery] = useState("");

  const filtered = users.filter(
    (u) =>
      u.name.toLowerCase().includes(query.toLowerCase()) ||
      u.email.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <DataTableCard
      headerContent={
        <CardTitle className="text-base font-semibold text-foreground">
          User Management
        </CardTitle>
      }
    >
      {error ? (
        <p className="p-4 text-sm text-muted-foreground">{error}</p>
      ) : (
        <DataTable
          columns={makeColumns(programs)}
          data={filtered}
          emptyLabel="No users found."
          pageSize={10}
          paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t} users`}
          toolbar={
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or email…"
              className="max-w-xs"
            />
          }
          onRowClick={async (row) => {
            await navigator.clipboard.writeText(row.original.email);
            toast.success(`Copied email for ${row.original.name}.`);
          }}
          renderRowContextMenu={(row) => {
            const user = row.original;
            return (
              <ContextMenuContent className="w-48">
                <ContextMenuItem
                  onClick={async () => {
                    await navigator.clipboard.writeText(user.email);
                    toast.success("Copied email to clipboard.");
                  }}
                >
                  <Copy className="size-3.5" />
                  <span>Copy Email</span>
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={async () => {
                    await navigator.clipboard.writeText(user.name);
                    toast.success("Copied name to clipboard.");
                  }}
                >
                  <Copy className="size-3.5" />
                  <span>Copy Name</span>
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem
                  onClick={() => {
                    window.location.href = `mailto:${user.email}`;
                  }}
                >
                  <Mail className="size-3.5" />
                  <span>Send Email</span>
                </ContextMenuItem>
              </ContextMenuContent>
            );
          }}
        />
      )}
    </DataTableCard>
  );
}
