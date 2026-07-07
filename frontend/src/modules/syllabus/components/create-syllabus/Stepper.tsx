"use client";

import { motion } from "motion/react";
import { Check } from "lucide-react";
import { cn } from "@/shared/lib/utils";

// ─── StepNode ─────────────────────────────────────────────────────────────────

function StepNode({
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
    <div className="flex flex-col items-center gap-2">
      <motion.div
        animate={{
          scale: active ? 1.1 : 1,
          backgroundColor: done || active ? "var(--primary)" : "var(--muted)",
          borderColor: done || active ? "var(--primary)" : "var(--border)",
        }}
        transition={{ type: "spring", stiffness: 400, damping: 25 }}
        className="size-11 rounded-full grid place-items-center text-sm font-bold border-2"
      >
        <motion.span
          animate={{ color: done || active ? "var(--primary-foreground)" : "var(--muted-foreground)" }}
          transition={{ duration: 0.15 }}
        >
          {done ? <Check className="size-5" strokeWidth={2.5} /> : index}
        </motion.span>
      </motion.div>
      <span
        className={cn(
          "text-xs font-medium whitespace-nowrap transition-colors duration-200",
          active || done ? "text-primary" : "text-muted-foreground",
        )}
      >
        {label}
      </span>
    </div>
  );
}

// ─── Stepper ─────────────────────────────────────────────────────────────────

export function Stepper({ step }: { step: number }) {
  return (
    <div className="flex items-start justify-center gap-0 mb-6">
      <StepNode
        label="Academic Context"
        index={1}
        done={step > 1}
        active={step === 1}
      />
      <motion.div
        animate={{ backgroundColor: step > 1 ? "var(--primary)" : "var(--border)" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="h-0.5 w-24 mt-5"
      />
      <StepNode
        label="Course Selection"
        index={2}
        done={step > 2}
        active={step === 2}
      />
      <motion.div
        animate={{ backgroundColor: step > 2 ? "var(--primary)" : "var(--border)" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="h-0.5 w-24 mt-5"
      />
      <StepNode label="Program Outcomes" index={3} active={step === 3} />
    </div>
  );
}
