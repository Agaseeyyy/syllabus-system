"use client";

import { IconSearch, IconPlus, IconUpload } from "@tabler/icons-react";
import { Trash2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";

import { Button } from "@/shared/components/ui/button";
import { DataViewToolbar } from "@/shared/components/data-display/data-view-toolbar";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { cardItem, staggerContainer } from "@/shared/lib/animations";

import type { InstructorSyllabusStatus } from "@/modules/syllabus/types/instructor-syllabus";

type SyllabiDataTableToolbarProps = {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: "all" | InstructorSyllabusStatus;
  onStatusChange: (value: string) => void;
  ayFilter: string;
  onAyFilterChange: (value: string) => void;
  academicYears: string[];
  rowSelectionCount: number;
  onBulkDeleteClick: () => void;
  currentPath: string;
};

export function SyllabiDataTableToolbar({
  search,
  onSearchChange,
  statusFilter,
  onStatusChange,
  ayFilter,
  onAyFilterChange,
  academicYears,
  rowSelectionCount,
  onBulkDeleteClick,
  currentPath,
}: SyllabiDataTableToolbarProps) {
  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      <DataViewToolbar
        start={
          <>
            <motion.div
              variants={cardItem}
              className="min-w-50 max-w-xs flex-1"
            >
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>
                    <IconSearch />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  className="fluid-sm"
                  placeholder="Search by code or title..."
                  value={search}
                  onChange={(e) => onSearchChange(e.target.value)}
                />
              </InputGroup>
            </motion.div>

            <motion.div variants={cardItem}>
              <Select value={ayFilter} onValueChange={onAyFilterChange}>
                <SelectTrigger className="w-38.75">
                  <SelectValue placeholder="All A.Y." />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup className="text-xs">
                    <SelectItem value="all">All A.Y.</SelectItem>
                    {academicYears.map((ay) => (
                      <SelectItem key={ay} value={ay}>
                        AY {ay}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </motion.div>

            <motion.div variants={cardItem}>
              <Select value={statusFilter} onValueChange={onStatusChange}>
                <SelectTrigger className="w-37">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="PENDING">Pending Review</SelectItem>
                    <SelectItem value="APPROVED">Approved</SelectItem>
                    <SelectItem value="REVISION">Revision Needed</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </motion.div>
          </>
        }
        end={
          <div className="flex gap-2 flex-col sm:flex-row">
            {rowSelectionCount > 0 && (
              <motion.div variants={cardItem}>
                <Button variant="destructive" onClick={onBulkDeleteClick}>
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete Selected
                </Button>
              </motion.div>
            )}
            <motion.div variants={cardItem}>
              <Button variant="outline">
                <IconUpload data-icon="inline-start" />
                Import
              </Button>
            </motion.div>
            <motion.div variants={cardItem}>
              <Button asChild>
                <Link href={`${currentPath}/create-syllabus`}>
                  <IconPlus data-icon="inline-start" />
                  New Syllabus
                </Link>
              </Button>
            </motion.div>
          </div>
        }
      />
    </motion.div>
  );
}
