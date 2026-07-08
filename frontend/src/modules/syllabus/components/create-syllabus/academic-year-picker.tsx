"use client";

import { motion } from "motion/react";

import { SelectableCard } from "@/shared/components/branding/selectable-card";
import { YEARS } from "@/modules/syllabus/lib/constants/academic";
import { staggerContainer, cardItem } from "@/shared/lib/animations";
import { cn } from "@/shared/lib/utils";
import { CheckIndicator } from "./check-indicator";
import { StepLabel } from "./step-label";

export function AcademicYearPicker({
  year,
  onYearChange,
}: {
  year: string;
  onYearChange: (value: string) => void;
}) {
  return (
    <div>
      <StepLabel index={1}>Select Academic Year</StepLabel>
      <motion.div
        className="grid gap-3 sm:grid-cols-3"
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
      >
        {YEARS.map((item) => {
          const selected = year === item.full;
          return (
            <motion.div key={item.id} variants={cardItem}>
              <SelectableCard
                active={selected}
                title={<span className="text-2xl font-bold">{item.id}</span>}
                description={
                  <span
                    className={cn(
                      "flex items-center gap-1 text-xs",
                      item.current
                        ? "font-medium text-chart-2"
                        : "text-muted-foreground",
                    )}
                  >
                    {item.current ? (
                      <span className="inline-block size-1.5 rounded-full bg-chart-2" />
                    ) : null}
                    {item.label}
                  </span>
                }
                badge={<CheckIndicator selected={selected} />}
                className={cn("text-left", !selected && "hover:bg-accent/30")}
                onSelect={() => onYearChange(item.full)}
              />
            </motion.div>
          );
        })}
      </motion.div>
    </div>
  );
}
