"use client";

import { motion } from "motion/react";
import { StepNode } from "./step-node";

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
