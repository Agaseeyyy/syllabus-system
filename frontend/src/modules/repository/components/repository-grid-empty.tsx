"use client";
import { motion } from "motion/react";
import { Package } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { fadeSlideUp } from "@/shared/lib/animations";

export function RepositoryGridEmpty() {
  return (
    <motion.div
      key="empty"
      variants={fadeSlideUp}
      initial="hidden"
      animate="visible"
      exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
      className="py-20"
    >
      <Empty className="border border-dashed border-border py-12">
        <EmptyHeader>
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.1, duration: 0.3, ease: "easeOut" }}
          >
            <EmptyMedia variant="icon">
              <Package className="size-4" />
            </EmptyMedia>
          </motion.div>
          <EmptyTitle>No archived records found</EmptyTitle>
          <EmptyDescription>
            Try adjusting your filters or search term.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </motion.div>
  );
}