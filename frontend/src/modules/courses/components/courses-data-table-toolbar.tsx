"use client";

import { IconPlus, IconSearch } from "@tabler/icons-react";
import { motion } from "motion/react";

import { Button } from "@/shared/components/ui/button";
import { DataViewToolbar } from "@/shared/components/data-display/data-view-toolbar";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import { cardItem, staggerContainer } from "@/shared/lib/animations";

export type CoursesDataTableToolbarProps = {
  search: string;
  onSearchChange: (value: string) => void;
  onCreate: () => void;
};

export function CoursesDataTableToolbar({
  search,
  onSearchChange,
  onCreate,
}: CoursesDataTableToolbarProps) {
  return (
    <motion.div variants={staggerContainer} initial="hidden" animate="visible">
      <DataViewToolbar
        start={
          <motion.div
            variants={cardItem}
            className="min-w-56 max-w-sm flex-1"
          >
            <InputGroup>
              <InputGroupAddon>
                <InputGroupText>
                  <IconSearch />
                </InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search by code, title, prerequisites, or program ID…"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                className="fluid-sm"
              />
            </InputGroup>
          </motion.div>
        }
        end={
          <motion.div variants={cardItem}>
            <Button type="button" onClick={onCreate}>
              <IconPlus data-icon="inline-start" />
              Add course
            </Button>
          </motion.div>
        }
      />
    </motion.div>
  );
}
