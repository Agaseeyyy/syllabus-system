"use client";

import { motion } from "motion/react";
import { StepNode } from "./step-node";

// ─── Stepper ─────────────────────────────────────────────────────────────────

export function Stepper({ step }: { step: number }) {
  return (
    <div className="flex items-start justify-center gap-0 mb-3 sm:mb-5 shrink-0">
      <StepNode
        label="Course Selection"
        index={1}
        done={step > 1}
        active={step === 1}
      />
      <motion.div
        animate={{ backgroundColor: step > 1 ? "var(--primary)" : "var(--border)" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="h-0.5 w-10 sm:w-16 md:w-20 mt-4 sm:mt-5"
      />
      <StepNode label="Program Outcomes" index={2} active={step === 2} />
    </div>
  );
}
