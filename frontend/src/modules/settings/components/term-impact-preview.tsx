"use client";

import { Info } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";

/**
 * Derives the exam/milestone week layout from a term length.
 * Mirrors the care-week insertion the AI scheduler performs server-side.
 */
function computeMilestones(termWeeks: number) {
  const totalWeeks = Math.max(4, termWeeks);
  const midtermExamWeek = Math.max(2, Math.floor((totalWeeks - 2) / 2) + 1);
  const midtermCareWeek = midtermExamWeek + 1;
  const finalExamWeek = Math.max(midtermCareWeek + 1, totalWeeks - 1);
  return { totalWeeks, midtermExamWeek, midtermCareWeek, finalExamWeek, finalCareWeek: totalWeeks };
}

interface TermImpactPreviewProps {
  termWeeks: number;
}

export function TermImpactPreview({ termWeeks }: TermImpactPreviewProps) {
  const { midtermExamWeek, midtermCareWeek, finalExamWeek, finalCareWeek } =
    computeMilestones(termWeeks);

  return (
    <Card className="border-border shadow-xs">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-semibold">
            Syllabus Schedule Impact
          </CardTitle>
          <Badge variant="outline" className="font-mono text-xs">
            Live Computation
          </Badge>
        </div>
        <CardDescription>
          Visual simulation of how AI syllabus generation maps course weeks according to current parameters.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {/* Key Metrics */}
        <div className="grid grid-cols-3 gap-2 p-3 rounded-lg bg-muted/40 border border-border text-center">
          <div>
            <div className="text-xl font-bold text-foreground tabular-nums">
              {termWeeks}
            </div>
            <div className="text-xs text-muted-foreground uppercase font-medium">
              Total Weeks
            </div>
          </div>
          <div>
            <div className="text-xl font-bold text-foreground tabular-nums">
              {termWeeks * 3}h
            </div>
            <div className="text-xs text-muted-foreground uppercase font-medium">
              Lecture Hours
            </div>
          </div>
          <div>
            <div className="text-xl font-bold text-foreground tabular-nums">
              {termWeeks * 3}h
            </div>
            <div className="text-xs text-muted-foreground uppercase font-medium">
              Lab Hours
            </div>
          </div>
        </div>

        {/* Milestones timeline */}
        <div className="flex flex-col gap-2.5 pt-1">
          <span className="text-xs font-semibold text-foreground">
            Estimated Exam & Milestone Distribution
          </span>

          <div className="relative pl-5 border-l-2 border-border space-y-3.5 text-xs">
            {/* Week 1 */}
            <div className="relative">
              <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-primary ring-4 ring-background" />
              <div className="flex items-baseline justify-between">
                <span className="font-semibold text-foreground">Week 1</span>
                <span className="text-xs text-muted-foreground">Orientation & Kickoff</span>
              </div>
              <p className="text-muted-foreground text-xs mt-0.5">
                Course Orientation, Grading System, Vision/Mission integration, & Course Introduction.
              </p>
            </div>

            {/* Instruction Weeks */}
            {midtermExamWeek > 2 && (
              <div className="relative">
                <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-border ring-4 ring-background" />
                <div className="flex items-baseline justify-between">
                  <span className="font-semibold text-foreground">
                    Weeks 2–{midtermExamWeek - 1}
                  </span>
                  <span className="text-xs text-muted-foreground">Pre-Midterm</span>
                </div>
                <p className="text-muted-foreground text-xs mt-0.5">
                  Foundational lectures, formative assessments, and introductory laboratory exercises.
                </p>
              </div>
            )}

            {/* Midterm Exam Week */}
            <div className="relative">
              <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-amber-500 ring-4 ring-background" />
              <div className="flex items-baseline justify-between">
                <span className="font-semibold text-amber-500">
                  Week {midtermExamWeek}
                </span>
                <Badge variant="outline" className="text-xs text-amber-500 border-amber-500/30 px-1.5 py-0 h-4">
                  Midterm Exam
                </Badge>
              </div>
              <p className="text-muted-foreground text-xs mt-0.5">
                Midterm examination period and summative evaluations on pre-midterm subject coverage.
              </p>
            </div>

            {/* Midterm Care Week */}
            <div className="relative">
              <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-emerald-500 ring-4 ring-background" />
              <div className="flex items-baseline justify-between">
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Week {midtermCareWeek}
                </span>
                <Badge variant="outline" className="text-xs text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/5 px-1.5 py-0 h-4 font-medium">
                  Care Week · No Activities
                </Badge>
              </div>
              <p className="text-muted-foreground text-xs mt-0.5">
                Midterm Care Week. Strictly zero academic activities or scheduled assessments. Reserved for mental health break, student feedback, and consultations.
              </p>
            </div>

            {/* Post-Midterm Instruction */}
            {finalExamWeek > midtermCareWeek + 1 && (
              <div className="relative">
                <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-border ring-4 ring-background" />
                <div className="flex items-baseline justify-between">
                  <span className="font-semibold text-foreground">
                    Weeks {midtermCareWeek + 1}–{finalExamWeek - 1}
                  </span>
                  <span className="text-xs text-muted-foreground">Post-Midterm</span>
                </div>
                <p className="text-muted-foreground text-xs mt-0.5">
                  Advanced course specializations, applied laboratory projects, and comprehensive practicum.
                </p>
              </div>
            )}

            {/* Final Exam Week */}
            <div className="relative">
              <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-chart-2 ring-4 ring-background" />
              <div className="flex items-baseline justify-between">
                <span className="font-semibold text-chart-2">
                  Week {finalExamWeek}
                </span>
                <Badge variant="outline" className="text-xs text-chart-2 border-chart-2/30 px-1.5 py-0 h-4">
                  Final Exam
                </Badge>
              </div>
              <p className="text-muted-foreground text-xs mt-0.5">
                Final Examination period, practical defense, and comprehensive learning outcome evaluations.
              </p>
            </div>

            {/* Post-Finals Care Week */}
            <div className="relative">
              <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-emerald-500 ring-4 ring-background" />
              <div className="flex items-baseline justify-between">
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Week {finalCareWeek}
                </span>
                <Badge variant="outline" className="text-xs text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/5 px-1.5 py-0 h-4 font-medium">
                  Care Week · No Activities
                </Badge>
              </div>
              <p className="text-muted-foreground text-xs mt-0.5">
                Post-Finals Care Week. Strictly zero class activities. Grade completion, student clearance, faculty deliberation, and term closing.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-primary/5 border border-primary/15 text-xs text-muted-foreground mt-2">
          <Info className="size-4 text-primary shrink-0 mt-0.5" />
          <span>
            Care Weeks contain zero assigned topics or assessments. The AI generator automatically distributes Intended Learning Outcomes (ILOs) strictly across instructional and examination periods.
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
