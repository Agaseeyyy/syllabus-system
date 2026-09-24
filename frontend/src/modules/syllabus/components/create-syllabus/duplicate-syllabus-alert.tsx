"use client";

import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";

import { Button } from "@/shared/components/ui/button";

type DuplicateSyllabusAlertProps = {
  message: string;
  onOpen: () => void;
};

export function DuplicateSyllabusAlert({
  message,
  onOpen,
}: DuplicateSyllabusAlertProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      role="alert"
      className="shrink-0 rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2"
    >
      <span className="text-destructive font-medium">
        {message ||
          "A syllabus already exists for this course, curriculum, and academic year."}
      </span>
      <Button
        variant="outline"
        size="sm"
        className="text-xs h-7 shrink-0"
        onClick={onOpen}
      >
        Open existing syllabus
        <ArrowRight data-icon="inline-end" className="size-3.5" />
      </Button>
    </motion.div>
  );
}
