"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SelectableCard } from "@/components/selectable-card";
import { Calendar, Check, Sparkles, Sun } from "lucide-react";
import type { SemesterValue } from "../types";
import { YEAR_META } from "../data";
import { staggerContainer, cardItem } from "@/lib/animations";
import { WizardStepCard } from "./WizardStepCard";

// ─── Props ────────────────────────────────────────────────────────────────────

interface AcademicStepProps {
  year: string;
  semester: SemesterValue;
  onYearChange: (v: string) => void;
  onSemesterChange: (v: SemesterValue) => void;
}

// ─── Semester config ──────────────────────────────────────────────────────────

const SEMESTERS: {
  value: SemesterValue;
  label: string;
  short: string;
  range: string;
}[] = [
  {
    value: "1st Semester",
    label: "1st Semester",
    short: "1st",
    range: "Aug – Dec",
  },
  {
    value: "2nd Semester",
    label: "2nd Semester",
    short: "2nd",
    range: "Jan – May",
  },
];

const YEARS = ["23-24", "24-25", "25-26"] as const;

// ─── AcademicStep ─────────────────────────────────────────────────────────────

export function AcademicStep({
  year,
  semester,
  onYearChange,
  onSemesterChange,
}: AcademicStepProps) {
  return (
    <WizardStepCard
      icon={<Calendar className="size-5" />}
      title="Define Academic Period"
      description="Ensure your syllabus aligns with the correct institutional calendar and curriculum version."
      contentClassName="flex flex-col gap-7 pt-2"
    >
        {/* ── Academic Year ── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 font-medium text-sm">
              <span className="size-5 rounded-full bg-secondary text-secondary-foreground grid place-items-center text-xs font-bold">
                1
              </span>
              Select Academic Year
            </div>
            <button className="text-xs text-primary hover:underline font-medium cursor-pointer">
              View Calendar
            </button>
          </div>

          <motion.div
            className="grid sm:grid-cols-3 gap-3"
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
          >
            {YEARS.map((y) => {
              const meta = YEAR_META[y];
              const selected = year === y;
              return (
                <motion.div
                  key={y}
                  variants={cardItem}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ duration: 0.15 }}
                >
                  <SelectableCard
                    active={selected}
                    title={<span className="text-2xl font-bold">{y}</span>}
                    description={
                      <span
                        className={cn(
                          "flex items-center gap-1 text-xs",
                          meta.current
                            ? "font-medium text-chart-2"
                            : "text-muted-foreground",
                        )}
                      >
                        {meta.current ? (
                          <span className="inline-block size-1.5 rounded-full bg-chart-2" />
                        ) : null}
                        {meta.label}
                      </span>
                    }
                    badge={
                      <div
                        className={cn(
                          "grid size-5 shrink-0 place-items-center rounded-full border-2 transition-all duration-150",
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/40 bg-transparent",
                        )}
                      >
                        {selected ? <Check className="size-3" strokeWidth={3} /> : null}
                      </div>
                    }
                    className={cn(
                      "text-left shadow-none",
                      !selected && "hover:bg-accent/30",
                    )}
                    onSelect={() => onYearChange(y)}
                  />
                </motion.div>
              );
            })}
          </motion.div>
        </div>

        {/* ── Semester ── */}
        <div>
          <div className="flex items-center gap-2 mb-3 font-medium text-sm">
            <span className="size-5 rounded-full bg-secondary text-secondary-foreground grid place-items-center text-xs font-bold">
              2
            </span>
            Select Semester
          </div>

          <motion.div
            className="grid sm:grid-cols-3 gap-3"
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
          >
            {SEMESTERS.map((s) => {
              const selected = semester === s.value;
              return (
                <motion.div
                  key={s.value}
                  variants={cardItem}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ duration: 0.15 }}
                >
                  <SelectableCard
                    active={selected}
                    title={s.label}
                    description={s.range}
                    indicator={
                      <div
                        className={cn(
                          "grid size-12 shrink-0 place-items-center rounded-xl text-lg font-bold transition-colors duration-150",
                          selected
                            ? "bg-primary/20 text-primary"
                            : "bg-secondary text-secondary-foreground",
                        )}
                      >
                        {s.value === "Summer" ? (
                          <Sun className="size-6" />
                        ) : (
                          s.short
                        )}
                      </div>
                    }
                    className="items-center p-5 text-center"
                    onSelect={() => onSemesterChange(s.value)}
                  />
                </motion.div>
              );
            })}
          </motion.div>
        </div>

        {/* ── Context hint ── */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3, duration: 0.25, ease: "easeOut" }}
        >
          <Alert className="border-primary/25 bg-primary/8">
            <Sparkles className="size-4 text-primary" />
            <AlertTitle>Context Awareness</AlertTitle>
            <AlertDescription>
              Selecting a past academic year will default to archive mode where
              AI suggestions are disabled to preserve historical accuracy.
              Future terms may have tentative curriculum data.
            </AlertDescription>
          </Alert>
        </motion.div>
    </WizardStepCard>
  );
}
