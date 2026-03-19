"use client";

import { WandSparklesIcon, ArrowRightIcon, ClockIcon } from "lucide-react";
import {
  Card,
  CardHeader,
  CardDescription,
  CardTitle,
  CardFooter,
  CardAction,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/status-badge";
import { Progress } from "@/components/ui/progress";
import Link from "next/link";
import { motion } from "motion/react";
import { staggerContainer, cardItem } from "@/lib/animations";
import type { SyllabiCard } from "../types";

const progressToneMap: Record<SyllabiCard["color"], string> = {
  primary:
    "[&_[data-slot=progress]]:bg-primary/20 [&_[data-slot=progress-indicator]]:bg-primary",
  "chart-1":
    "[&_[data-slot=progress]]:bg-chart-1/20 [&_[data-slot=progress-indicator]]:bg-chart-1",
  "chart-2":
    "[&_[data-slot=progress]]:bg-chart-2/20 [&_[data-slot=progress-indicator]]:bg-chart-2",
  "chart-3":
    "[&_[data-slot=progress]]:bg-chart-3/20 [&_[data-slot=progress-indicator]]:bg-chart-3",
  "chart-4":
    "[&_[data-slot=progress]]:bg-chart-4/20 [&_[data-slot=progress-indicator]]:bg-chart-4",
  secondary:
    "[&_[data-slot=progress]]:bg-secondary/20 [&_[data-slot=progress-indicator]]:bg-secondary",
  destructive:
    "[&_[data-slot=progress]]:bg-destructive/20 [&_[data-slot=progress-indicator]]:bg-destructive",
};

interface QuickActionsProps {
  cards: SyllabiCard[];
}

export function QuickActions({ cards }: QuickActionsProps) {
  const lastDraft = cards.find((c) => c.status === "Draft");

  return (
    <motion.div
      className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      <motion.div variants={cardItem}>
        <Link
          href="/instructors/syllabi-list/create-syllabus"
          className="group block h-full"
        >
          <motion.div
            whileHover={{ scale: 1.02, y: -3 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="h-full"
          >
            <Card className="@container/card bg-primary h-full min-h-44 cursor-pointer flex flex-col">
              <CardHeader>
                <CardDescription />
                <CardTitle>
                  <div className="bg-primary-foreground/20 w-fit p-3 rounded-lg">
                    <WandSparklesIcon className="text-primary-foreground" />
                  </div>
                </CardTitle>
                <CardAction>
                  <div className="ml-auto">
                    <StatusBadge
                      status="AI Assisted"
                      className="bg-primary-foreground/15 border-primary-foreground/30 text-primary-foreground"
                    />
                  </div>
                </CardAction>
              </CardHeader>
              <CardFooter className="flex-col items-start gap-1.5">
                <p className="font-bold text-2xl text-primary-foreground">
                  Draft New Syllabus
                </p>
                <p className="text-primary-foreground/80 text-sm">
                  Use AI to generate learning outcomes and course outlines in
                  seconds.
                </p>
              </CardFooter>
            </Card>
          </motion.div>
        </Link>
      </motion.div>

      <motion.div variants={cardItem}>
        {lastDraft ? (
          <a href="/instructors/draft-syllabus" className="group block h-full">
            <motion.div
              whileHover={{ scale: 1.02, y: -3 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="h-full"
            >
              <Card className="@container/card h-full min-h-44 cursor-pointer flex flex-col">
                <CardHeader className="flex-1">
                  <CardTitle>
                    <div className="bg-accent w-fit p-3 rounded-lg">
                      <ArrowRightIcon className="text-foreground" />
                    </div>
                  </CardTitle>
                  <CardAction>
                    <div className="ml-auto">
                      <StatusBadge status={lastDraft.courseCode} />
                    </div>
                  </CardAction>
                </CardHeader>
                <CardFooter className="flex-col items-start gap-3">
                  <div>
                    <p className="font-bold text-2xl text-foreground">
                      Continue Last Draft
                    </p>
                    <p className="text-muted-foreground text-sm mt-1 line-clamp-1">
                      {lastDraft.courseTitle}
                    </p>
                  </div>
                  <div className="w-full space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <ClockIcon className="size-3" />
                        {lastDraft.updatedAt}
                      </span>
                      <span className="font-semibold text-foreground">
                        {lastDraft.completion}%
                      </span>
                    </div>
                    <div className={progressToneMap[lastDraft.color]}>
                      <Progress value={lastDraft.completion} />
                    </div>
                  </div>
                </CardFooter>
              </Card>
            </motion.div>
          </a>
        ) : (
          <a
            href="/instructors/syllabi-list/create-syllabus"
            className="group block h-full"
          >
            <motion.div
              whileHover={{ scale: 1.02, y: -3 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="h-full"
            >
              <Card className="@container/card h-full min-h-44 cursor-pointer border-dashed flex flex-col">
                <CardHeader className="flex-1">
                  <CardDescription />
                  <CardTitle>
                    <div className="bg-accent w-fit p-3 rounded-lg">
                      <ArrowRightIcon className="text-foreground" />
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardFooter className="flex-col items-start gap-1.5">
                  <p className="font-bold text-2xl text-foreground">
                    No Drafts Yet
                  </p>
                  <p className="text-muted-foreground text-sm">
                    Start a new syllabus to see your draft here.
                  </p>
                </CardFooter>
              </Card>
            </motion.div>
          </a>
        )}
      </motion.div>
    </motion.div>
  );
}
