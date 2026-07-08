"use client";

import { motion } from "motion/react";
import { Search } from "lucide-react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

export function EmptyCourseSearch() {
  return (
    <motion.div
      key="empty"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="col-span-3"
    >
      <Empty className="border border-dashed border-border py-10">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Search className="size-4" />
          </EmptyMedia>
          <EmptyTitle>No courses match your search</EmptyTitle>
          <EmptyDescription>
            Try a different course code or course title.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </motion.div>
  );
}
