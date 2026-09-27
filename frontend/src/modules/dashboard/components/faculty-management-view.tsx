"use client";

import { useMemo, useState, useDeferredValue } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpDown, Check, Filter, Search, Eye, Mail, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import { cn } from "@/shared/utils/utils";
import type { FacultyMember } from "@/shared/types/faculty";

import { createFacultyColumns } from "./faculty-management-view/columns";

type SortMode = "none" | "name-asc" | "name-desc";

export function FacultyManagementView({
  faculty,
  queuePath,
  canManage,
  programs,
}: {
  faculty: FacultyMember[];
  /** Role-appropriate syllabi landing page the row actions point to. */
  queuePath: string;
  /** Dean staff may edit roles and programs inline; program chairs may not. */
  canManage: boolean;
  programs: { id: string; name: string }[];
}) {
  const router = useRouter();
  const columns = useMemo(
    () => createFacultyColumns(queuePath, { canManage, programs }),
    [queuePath, canManage, programs],
  );
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [roleFilter, setRoleFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<SortMode>("none");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 5,
  });

  const roles = useMemo(
    () => Array.from(new Set(faculty.map((m) => m.role))).sort(),
    [faculty],
  );

  const filteredFaculty = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    let result = faculty;

    if (roleFilter) {
      result = result.filter((m) => m.role === roleFilter);
    }
    if (query) {
      result = result.filter(
        (m) =>
          m.name.toLowerCase().includes(query) ||
          m.email.toLowerCase().includes(query) ||
          m.role.toLowerCase().includes(query) ||
          m.assignedCourses.some((c) => c.toLowerCase().includes(query)),
      );
    }

    if (sort === "name-asc") {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    } else if (sort === "name-desc") {
      result = [...result].sort((a, b) => b.name.localeCompare(a.name));
    }

    return result;
  }, [faculty, deferredSearch, roleFilter, sort]);

  function handleSearch(value: string) {
    setSearch(value);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }

  function cycleSort() {
    setSort((current) =>
      current === "none" ? "name-asc" : current === "name-asc" ? "name-desc" : "none",
    );
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }

  function handleRoleFilter(value: string | null) {
    setRoleFilter(value);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }

  const toolbar = (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3">
          <p className="text-base font-semibold text-foreground">
            Faculty List
          </p>
          <Popover>
            <Tooltip>
              <PopoverTrigger asChild>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Filter faculty list"
                  >
                    <Filter className={cn(roleFilter && "text-primary")} />
                  </Button>
                </TooltipTrigger>
              </PopoverTrigger>
              <TooltipContent sideOffset={8}>
                {roleFilter ? `Filtered: ${roleFilter}` : "Filter"}
              </TooltipContent>
            </Tooltip>
            <PopoverContent align="start" className="w-64">
              <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Filter by role
              </p>
              <Button
                type="button"
                variant="ghost"
                className="flex w-full items-center justify-between"
                onClick={() => handleRoleFilter(null)}
              >
                All roles
                {!roleFilter ? <Check className="size-4 text-primary" /> : null}
              </Button>
              {roles.map((role) => (
                <Button
                  key={role}
                  type="button"
                  variant="ghost"
                  className="flex w-full items-center justify-between text-left"
                  onClick={() => handleRoleFilter(role)}
                >
                  <span className="truncate">{role}</span>
                  {roleFilter === role ? (
                    <Check className="size-4 shrink-0 text-primary" />
                  ) : null}
                </Button>
              ))}
            </PopoverContent>
          </Popover>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Sort faculty list"
                onClick={cycleSort}
              >
                <ArrowUpDown className={cn(sort !== "none" && "text-primary")} />
              </Button>
            </TooltipTrigger>
            <TooltipContent sideOffset={8}>
              {sort === "name-asc"
                ? "Sorted A–Z"
                : sort === "name-desc"
                  ? "Sorted Z–A"
                  : "Sort by name"}
            </TooltipContent>
          </Tooltip>
        </div>
        <InputGroup className="w-full lg:w-72">
          <InputGroupAddon>
            <InputGroupText>
              <Search />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Search faculty..."
            aria-label="Search faculty"
            value={search}
            onChange={(event) => handleSearch(event.target.value)}
          />
        </InputGroup>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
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
            onRowClick={(row) => {
              router.push(
                `${queuePath}?faculty=${encodeURIComponent(row.original.name)}`,
              );
            }}
            renderRowContextMenu={(row) => (
              <ContextMenuContent className="w-48">
                <ContextMenuItem
                  onClick={() =>
                    router.push(
                      `${queuePath}?faculty=${encodeURIComponent(row.original.name)}`,
                    )
                  }
                >
                  <Eye className="size-3.5" />
                  <span>View Syllabi</span>
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={async () => {
                    await navigator.clipboard.writeText(row.original.email);
                    toast.success("Email copied to clipboard!");
                  }}
                >
                  <Copy className="size-3.5" />
                  <span>Copy Email</span>
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem
                  onClick={() => {
                    window.location.href = `mailto:${row.original.email}`;
                  }}
                >
                  <Mail className="size-3.5" />
                  <span>Send Email</span>
                </ContextMenuItem>
              </ContextMenuContent>
            )}
          />
        </DataTableCard>
      </div>
    </div>
  );
}
