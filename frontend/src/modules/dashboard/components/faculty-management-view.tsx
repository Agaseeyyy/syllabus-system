"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { ArrowUpDown, Filter, Search } from "lucide-react";
import { DownloadIcon } from "lucide-react";

import { cardItem, staggerContainer } from "@/shared/lib/animations";
import { Button } from "@/shared/components/ui/button";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";

import { FACULTY_MEMBERS } from "../data/mock/faculty-management";
import { columns } from "./faculty-management-view/columns";

export function FacultyManagementView() {
  const [search, setSearch] = useState("");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 5,
  });

  const filteredFaculty = FACULTY_MEMBERS.filter((member) => {
    const query = search.trim().toLowerCase();
    if (!query) return true;

    return (
      member.name.toLowerCase().includes(query) ||
      member.email.toLowerCase().includes(query) ||
      member.role.toLowerCase().includes(query) ||
      member.assignedCourses.some((course) =>
        course.toLowerCase().includes(query),
      )
    );
  });

  function handleSearch(value: string) {
    setSearch(value);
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
          <Button variant="ghost" size="icon" aria-label="Filter faculty list">
            <Filter />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Sort faculty list">
            <ArrowUpDown />
          </Button>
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

      <motion.div variants={cardItem}>
        <Button>
          <DownloadIcon data-icon="inline-start" />
          Export Faculty Report
        </Button>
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
