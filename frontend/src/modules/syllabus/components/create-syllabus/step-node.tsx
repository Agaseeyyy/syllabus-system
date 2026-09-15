"use client";

import { motion } from "motion/react";
import { Check } from "lucide-react";
import { cn } from "@/shared/utils/utils";

export function StepNode({
  label,
  index,
  done = false,
  active = false,
}: {
  label: string;
  index: number;
  done?: boolean;
  active?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 sm:gap-2">
      <motion.div
        animate={{
          scale: active ? 1.05 : 1,
          backgroundColor: done || active ? "var(--primary)" : "var(--muted)",
          borderColor: done || active ? "var(--primary)" : "var(--border)",
        }}
        transition={{ type: "spring", stiffness: 400, damping: 25 }}
        className="size-8 sm:size-10 rounded-full grid place-items-center text-xs sm:text-sm font-bold border-2"
      >
        <motion.span
          animate={{ color: done || active ? "var(--primary-foreground)" : "var(--muted-foreground)" }}
          transition={{ duration: 0.15 }}
        >
          {done ? <Check className="size-4 sm:size-5" strokeWidth={2.5} /> : index}
        </motion.span>
      </motion.div>
      <span
        className={cn(
          "text-[11px] sm:text-xs font-medium text-center transition-colors duration-200",
          active || done ? "text-primary" : "text-muted-foreground",
        )}
      >
        {label}
      </span>
    </div>
  );
}
