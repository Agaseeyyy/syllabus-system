"use client";

import { WandSparklesIcon, ArrowRightIcon, ClockIcon } from "lucide-react";
import {
  Card,
  CardHeader,
  CardDescription,
  CardTitle,
  CardFooter,
  CardAction,
} from "@/shared/components/ui/card";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { ProgressSummary } from "@/shared/components/data-display/progress-summary";
import Link from "next/link";
import { motion } from "motion/react";
import { staggerContainer, cardItem } from "@/shared/lib/animations";
import type { SyllabiCard } from "@/shared/types/dashboard";
import { completionColorMap, progressColorMap } from "@/shared/lib/dashboard-colors";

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
          <InteractiveCard hoverY={-3} hoverScale={1.02}>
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
              <CardFooter className="flex-col items-start gap-1.5 bg-primary border-0">
                <p className="font-bold fluid-lg text-primary-foreground">
                  Draft New Syllabus
                </p>
                <p className="text-primary-foreground/80 fluid-sm">
                  Use AI to generate learning outcomes and course outlines in
                  seconds.
                </p>
              </CardFooter>
            </Card>
          </InteractiveCard>
        </Link>
      </motion.div>

      <motion.div variants={cardItem}>
        {lastDraft ? (
          <Link
            href={
              lastDraft
                ? `/instructors/syllabi-list/${lastDraft.id}`
                : "/instructors/create-syllabus"
            }
            className="group block h-full"
          >
            <InteractiveCard hoverY={-3} hoverScale={1.02}>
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
                <CardFooter className="flex-col items-start gap-3 bg-sidebar border-0">
                  <div>
                    <p className="font-bold fluid-lg text-foreground">
                      Continue Last Draft
                    </p>
                    <p className="text-muted-foreground fluid-xs mt-1 line-clamp-1">
                      {lastDraft.title}
                    </p>
                  </div>
                  <ProgressSummary
                    value={lastDraft.completion}
                    label={
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <ClockIcon className="size-3" />
                        {lastDraft.updatedAt}
                      </span>
                    }
                    valueClassName={completionColorMap[lastDraft.color]}
                    progressClassName={progressColorMap[lastDraft.color]}
                    className="w-full"
                  />
                </CardFooter>
              </Card>
            </InteractiveCard>
          </Link>
        ) : (
          <Link
            href="/instructors/syllabi-list/create-syllabus"
            className="group block h-full"
          >
            <InteractiveCard hoverY={-3} hoverScale={1.02}>
              <Card className="@container/card h-full min-h-44 cursor-pointer border-dashed flex flex-col">
                <CardHeader className="flex-1">
                  <CardDescription />
                  <CardTitle>
                    <div className="bg-accent w-fit p-3 rounded-lg">
                      <ArrowRightIcon className="text-foreground" />
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardFooter className="flex-col items-start gap-1.5 bg-sidebar border-0">
                  <p className="font-bold text-2xl text-foreground">
                    No Drafts Yet
                  </p>
                  <p className="text-muted-foreground text-sm">
                    Start a new syllabus to see your draft here.
                  </p>
                </CardFooter>
              </Card>
            </InteractiveCard>
          </Link>
        )}
      </motion.div>
    </motion.div>
  );
}
