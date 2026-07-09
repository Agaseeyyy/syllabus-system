"use client";

import type * as React from "react";
import { IconSearch, IconPlus, IconFilter } from "@tabler/icons-react";
import { motion } from "motion/react";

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
import { UploadTemplateDialog } from "./upload-template-dialog";

export type TemplateDataTableToolbarProps = {
  search: string;
  statusFilter: string;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  trigger?: React.ReactNode;
};

export function TemplateDataTableToolbar({
  search,
  statusFilter,
  onSearchChange,
  onStatusChange,
  trigger,
}: TemplateDataTableToolbarProps) {
  return (
    <motion.div variants={staggerContainer} initial="hidden" animate="visible">
      <DataViewToolbar
        start={
          <>
            <motion.div
              variants={cardItem}
              className="min-w-56 flex-1 max-w-sm"
            >
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>
                    <IconSearch />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search templates..."
                  value={search}
                  onChange={(event) => onSearchChange(event.target.value)}
                  className="fluid-sm"
                />
              </InputGroup>
            </motion.div>

            <motion.div variants={cardItem}>
              <Select value={statusFilter} onValueChange={onStatusChange}>
                <SelectTrigger className="w-42 gap-2">
                  <IconFilter className="text-muted-foreground shrink-0" />
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="archived">Archived</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </motion.div>
          </>
        }
        end={
          <motion.div variants={cardItem}>
            {trigger === undefined ? (
              <UploadTemplateDialog>
                <Button>
                  <IconPlus data-icon="inline-start" />
                  New Template
                </Button>
              </UploadTemplateDialog>
            ) : (
              trigger
            )}
          </motion.div>
        }
      />
    </motion.div>
  );
}
