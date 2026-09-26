"use client";

import { useEffect, useState } from "react";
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
import { Copy, Info, Mail, Shield } from "lucide-react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";
import { toast } from "sonner";
import type { AdminUser } from "@/modules/admin/data/get-users";
import { cn } from "@/shared/utils/utils";
import { makeColumns, type SortField } from "./users-table-columns";

// Props contract for the program list. The data now comes from the courses
// module's cached loader, and admin components must not import courses types,
// so the shape is declared here and satisfied structurally.
export type AdminProgram = {
  id: string;
  name: string;
};

// Radix Select forbids an empty-string item value (it is reserved for clearing
// the selection), so the program filter uses a sentinel that the backend never
// sees as a real id.
const ALL_PROGRAMS = "__all__";

const USERS_BASE_PATH = "/admin/users";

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
              <CardTitle>
                User Management
              </CardTitle>
              {total > 0 ? (
                <Badge variant="outline" size="pill" semibold>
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
