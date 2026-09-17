"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { Copy, Info, Mail, Shield, ArrowUpDown } from "lucide-react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";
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
// the selection), so the filter and the per-row "no program" options use
// sentinels that the backend never sees as a real id.
const ALL_PROGRAMS = "__all__";
const NO_PROGRAM = "__none__";

const USERS_BASE_PATH = "/admin/users";

// Sort columns the server accepts. `program` orders by `User.programId`, so
// ascending puts users with no program on top.
type SortField = "name" | "email" | "role" | "program";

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

function makeColumns({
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

export function UsersTable({
  users,
  total,
  page,
  pageSize,
  error,
  programs,
  query,
  programFilter,
  needsAssignment,
  sort,
}: {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
  error?: string;
  programs: AdminProgram[];
  query: string;
  programFilter: string | null;
  needsAssignment: boolean;
  sort?: string;
}) {
  const router = useRouter();
  const [queryDraft, setQueryDraft] = useState(query);

  // Every filter and the page number live in the URL, so the server component
  // refetches one page on each navigation and the URL is shareable.
  function buildHref(overrides: Record<string, string | null | undefined>) {
    const params = new URLSearchParams();
    const merged: Record<string, string | null | undefined> = {
      q: query || undefined,
      program: programFilter || undefined,
      needs: needsAssignment ? "true" : undefined,
      sort: sort || undefined,
      // Page resets whenever a filter changes.
      page: String(page),
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) params.set(key, value);
    }
    const qs = params.toString();
    return qs ? `${USERS_BASE_PATH}?${qs}` : USERS_BASE_PATH;
  }

  const pushHref = (overrides: Record<string, string | null | undefined>) =>
    router.push(buildHref(overrides));

  // Debounced search: push q once typing settles.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (queryDraft.trim() !== query) {
        pushHref({ q: queryDraft.trim() || undefined, page: undefined });
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryDraft]);

  function handleSort(field: SortField) {
    const current = sort?.startsWith(`${field}:`) ? sort?.split(":")[1] : undefined;
    // First click sorts ascending; clicking the same column flips. The one
    // exception is `program`, where ascending (no program first) is the useful
    // default, so it starts there too.
    const next = current === "asc" ? "desc" : "asc";
    pushHref({ sort: `${field}:${next}`, page: undefined });
  }

  return (
    <DataTableCard
      headerContent={
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <CardTitle className="text-base font-semibold text-foreground">
                User Management
              </CardTitle>
              {total > 0 ? (
                <Badge
                  variant="outline"
                  className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                >
                  {total} users
                </Badge>
              ) : null}
            </div>
            <div className="flex items-center gap-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex cursor-help text-muted-foreground">
                    <Info className="size-3.5" />
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={8}>
                  Unassigned Program Chairs and Dean Staff have no program scope and see nothing
                  until assigned. They sort to the top by default.
                </TooltipContent>
              </Tooltip>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={queryDraft}
              onChange={(e) => setQueryDraft(e.target.value)}
              placeholder="Search name or email…"
              aria-label="Search users"
              className="max-w-xs"
            />
            <Select
              value={programFilter ?? ALL_PROGRAMS}
              onValueChange={(value) =>
                pushHref({
                  program: value === ALL_PROGRAMS ? undefined : value,
                  page: undefined,
                })
              }
            >
              <SelectTrigger aria-label="Filter by program" size="sm" className="w-36">
                <SelectValue placeholder="All Programs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_PROGRAMS}>All Programs</SelectItem>
                {programs.map((program) => (
                  <SelectItem key={program.id} value={program.id}>
                    {program.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <button
              type="button"
              onClick={() =>
                pushHref({
                  needs: needsAssignment ? undefined : "true",
                  page: undefined,
                })
              }
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
                needsAssignment
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Shield className="size-3.5" />
              Needs assignment
            </button>
          </div>
        </div>
      }
    >
      {error ? (
        <p className="p-4 text-sm text-muted-foreground">{error}</p>
      ) : (
        <DataTable
          columns={makeColumns({ programs, sort, onSort: handleSort })}
          data={users}
          emptyLabel="No users found."
          manualPagination
          rowCount={total}
          pagination={{ pageIndex: page - 1, pageSize }}
          onPaginationChange={(updater) => {
            const next =
              typeof updater === "function" ? updater({ pageIndex: page - 1, pageSize }) : updater;
            pushHref({
              page: next.pageIndex === 0 ? undefined : String(next.pageIndex + 1),
            });
          }}
          paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t} users`}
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
