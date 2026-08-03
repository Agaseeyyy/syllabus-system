"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpDown, Check, Filter, Search } from "lucide-react";

import { cardItem, staggerContainer } from "@/shared/lib/animations";
import { Button } from "@/shared/components/ui/button";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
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
import { cn } from "@/shared/lib/utils";

import { FACULTY_MEMBERS } from "../data/mock/faculty-management";
import { columns } from "./faculty-management-view/columns";

type SortMode = "none" | "name-asc" | "name-desc";

export function FacultyManagementView() {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<SortMode>("none");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 5,
  });

  const roles = useMemo(
    () => Array.from(new Set(FACULTY_MEMBERS.map((m) => m.role))).sort(),
    [],
  );

  const filteredFaculty = useMemo(() => {
    const query = search.trim().toLowerCase();
    let result = FACULTY_MEMBERS;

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
  }, [search, roleFilter, sort]);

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
          <Popover>
            <Tooltip>
              <PopoverTrigger asChild>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Filter faculty list"
                    className={cn(roleFilter && "text-primary")}
                  >
                    <Filter />
                  </Button>
                </TooltipTrigger>
              </PopoverTrigger>
              <TooltipContent sideOffset={8}>
                {roleFilter ? `Filtered: ${roleFilter}` : "Filter"}
              </TooltipContent>
            </Tooltip>
            <PopoverContent align="start" className="w-64 p-2">
              <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Filter by role
              </p>
              <button
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-sm text-foreground hover:bg-accent"
                onClick={() => handleRoleFilter(null)}
              >
                All roles
                {!roleFilter ? <Check className="size-4 text-primary" /> : null}
              </button>
              {roles.map((role) => (
                <button
                  key={role}
                  className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm text-foreground hover:bg-accent"
                  onClick={() => handleRoleFilter(role)}
                >
                  <span className="truncate">{role}</span>
                  {roleFilter === role ? (
                    <Check className="size-4 shrink-0 text-primary" />
                  ) : null}
                </button>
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
                className={cn(sort !== "none" && "text-primary")}
              >
                <ArrowUpDown />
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
          {process.env.NODE_ENV === "development" && (
            <div className="mx-4 mb-2 rounded-md border border-dashed border-muted-foreground/20 bg-muted/30 px-3 py-1.5 text-center text-xs text-muted-foreground/60">
              Showing sample data — connect to faculty database for live records
            </div>
          )}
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
