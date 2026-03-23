"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Calendar, Check, Sparkles, Sun } from "lucide-react";
import type { SemesterValue } from "../types";
import { YEAR_META } from "../data";
import { staggerContainer, cardItem } from "@/lib/animations";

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
    <Card className="border-border shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-3 text-2xl font-bold">
          <div className="size-9 rounded-lg bg-primary/15 text-primary grid place-items-center shrink-0">
            <Calendar className="size-5" />
          </div>
          Define Academic Period
        </CardTitle>
        <p className="text-muted-foreground text-sm leading-relaxed mt-1">
          Ensure your syllabus aligns with the correct institutional calendar
          and curriculum version.
        </p>
      </CardHeader>

      <CardContent className="space-y-7 pt-2">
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
                <motion.button
                  key={y}
                  variants={cardItem}
                  onClick={() => onYearChange(y)}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  animate={{
                    borderColor: selected ? "var(--primary)" : "var(--border)",
                    backgroundColor: selected
                      ? "color-mix(in srgb, var(--primary) 8%, transparent)"
                      : "var(--card)",
                  }}
                  transition={{ duration: 0.15 }}
                  className={cn(
                    "relative rounded-xl border p-4 text-left shadow-none",
                    selected ? "shadow-sm" : "hover:bg-accent/30",
                  )}
                >
                  {/* Radio indicator */}
                  <div
                    className={cn(
                      "absolute top-3 right-3 size-5 rounded-full border-2 grid place-items-center transition-all duration-150",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/40 bg-transparent",
                    )}
                  >
                    {selected && <Check className="size-3" strokeWidth={3} />}
                  </div>

                  <div className="text-2xl font-bold text-foreground mb-1">
                    {y}
                  </div>
                  <div
                    className={cn(
                      "text-xs flex items-center gap-1",
                      meta.current
                        ? "text-chart-2 font-medium"
                        : "text-muted-foreground",
                    )}
                  >
                    {meta.current && (
                      <span className="size-1.5 rounded-full bg-chart-2 inline-block" />
                    )}
                    {meta.label}
                  </div>
                </motion.button>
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
                <motion.button
                  key={s.value}
                  variants={cardItem}
                  onClick={() => onSemesterChange(s.value)}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  animate={{
                    borderColor: selected ? "var(--primary)" : "var(--border)",
                    backgroundColor: selected
                      ? "color-mix(in srgb, var(--primary) 8%, transparent)"
                      : "var(--card)",
                  }}
                  transition={{ duration: 0.15 }}
                  className="rounded-xl border p-5 text-center flex flex-col items-center gap-2"
                >
                  <div
                    className={cn(
                      "size-12 rounded-xl grid place-items-center text-lg font-bold transition-colors duration-150",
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
                  <div>
                    <div className="font-semibold text-sm text-foreground">
                      {s.label}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {s.range}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </motion.div>
        </div>

        {/* ── Context hint ── */}
        <motion.div
          className="rounded-xl border border-primary/25 bg-primary/8 p-4 flex items-start gap-3"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3, duration: 0.25, ease: "easeOut" }}
        >
          <div className="size-8 rounded-full bg-primary/20 text-primary grid place-items-center shrink-0">
            <Sparkles className="size-4" />
          </div>
          <div>
            <div className="font-semibold text-sm text-foreground">
              Context Awareness
            </div>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              Selecting a past academic year will default to archive mode where
              AI suggestions are disabled to preserve historical accuracy.
              Future terms may have tentative curriculum data.
            </p>
          </div>
        </motion.div>
      </CardContent>
    </Card>
  );
}
