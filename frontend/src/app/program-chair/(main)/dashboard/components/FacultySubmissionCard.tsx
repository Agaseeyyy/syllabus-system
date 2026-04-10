"use client";

import { motion } from "motion/react";
import { cardItem, staggerContainer } from "@/lib/animations";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardAction,
} from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import Link from "next/link";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface FacultyMember {
  id: string;
  name: string;
  initials: string;
  coursesAssigned: number;
  submissionPercentage: number;
}

interface FacultySubmissionCardProps {
  faculty?: FacultyMember[];
}

// ─── Default mock data ────────────────────────────────────────────────────────

const DEFAULT_FACULTY: FacultyMember[] = [
  {
    id: "1",
    name: "Dr. R. Alcantara",
    initials: "RA",
    coursesAssigned: 4,
    submissionPercentage: 100,
  },
  {
    id: "2",
    name: "Prof. M. Cruz",
    initials: "MC",
    coursesAssigned: 3,
    submissionPercentage: 66,
  },
  {
    id: "3",
    name: "Prof. J. Santos",
    initials: "JS",
    coursesAssigned: 5,
    submissionPercentage: 40,
  },
  {
    id: "4",
    name: "Prof. A. David",
    initials: "AD",
    coursesAssigned: 2,
    submissionPercentage: 0,
  },
  {
    id: "5",
    name: "Prof. G. Lim",
    initials: "GL",
    coursesAssigned: 3,
    submissionPercentage: 100,
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getProgressColor(pct: number): string {
  if (pct === 100) return"[&_[data-slot=progress]]:bg-chart-2/20 [&_[data-slot=progress-indicator]]:bg-chart-2";
  if (pct >= 60) return "[&_[data-slot=progress]]:bg-chart-3/20 [&_[data-slot=progress-indicator]]:bg-chart-3";
  if (pct > 0) return "[&_[data-slot=progress]]:bg-chart-1/20 [&_[data-slot=progress-indicator]]:bg-chart-1";
  return "[&_[data-slot=progress]]:bg-danger/20 [&_[data-slot=progress-indicator]]:bg-danger";
}

function getPercentageColor(pct: number): string {
  if (pct === 100) return "text-chart-2";
  if (pct >= 60) return "text-chart-3";
  if (pct > 0) return "text-chart-1";
  return "text-danger";
}

// ─── Component ────────────────────────────────────────────────────────────────

export function FacultySubmissionCard({
  faculty = DEFAULT_FACULTY,
}: FacultySubmissionCardProps) {
  return (
    <motion.div
      variants={cardItem}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="h-full"
    >
      <Card className="h-full flex flex-col">
        <CardHeader>
          <CardTitle className="text-base font-semibold text-foreground">
            Faculty Submission Progress
          </CardTitle>
          <CardAction>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-primary hover:text-primary/80 font-medium px-0"
              asChild
            >
              <Link href="/program-chair/faculty">View All</Link>
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="flex-1 flex flex-col gap-0 pb-4">
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="flex flex-col divide-y divide-border"
          >
            {faculty.map((member) => (
              <motion.div
                key={member.id}
                variants={cardItem}
                className="flex flex-col gap-2 py-3 first:pt-0"
              >
                <div className="flex items-center gap-3">
                  <Avatar className="size-8 shrink-0">
                    <AvatarFallback className="text-xs font-semibold bg-muted text-muted-foreground">
                      {member.initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {member.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {member.coursesAssigned} Course
                      {member.coursesAssigned !== 1 ? "s" : ""} Assigned
                    </p>
                  </div>
                  <span
                    className={cn(
                      "text-sm font-bold shrink-0 tabular-nums",
                      getPercentageColor(member.submissionPercentage),
                    )}
                  >
                    {member.submissionPercentage}%
                  </span>
                </div>
                <div className={cn(getProgressColor(member.submissionPercentage))}>
                  <Progress
                    value={member.submissionPercentage}
                    className="h-1.5"
                  />
                </div>
              </motion.div>
            ))}
          </motion.div>
        </CardContent>
      </Card>
    </motion.div>
  );
}
