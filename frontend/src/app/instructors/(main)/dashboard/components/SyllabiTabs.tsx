"use client";

import { ArrowRightIcon } from "lucide-react";
import { Eye, FileEdit, Download, RotateCcw, Trash2 } from "lucide-react";
import {
  Card,
  CardHeader,
  CardDescription,
  CardTitle,
  CardAction,
  CardFooter,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge, CourseCodeBadge } from "@/components/status-badge";
import { ActionMenu } from "@/components/action-menu";
import type { ActionMenuItem } from "@/components/action-menu";
import { InteractiveCard } from "@/components/interactive-card";
import { ProgressSummary } from "@/components/progress-summary";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import type { SyllabiCard, TabCounts } from "../types";
import { motion, AnimatePresence } from "motion/react";
import { staggerContainer, cardItem, tabFade } from "@/lib/animations";
import { completionColorMap, progressColorMap } from "../contants";
import Link from "next/link";

// ─── Action label per status ──────────────────────────────────────────────────

function getCardAction(status: SyllabiCard["status"]): {
  label: string;
  href: string;
} {
  switch (status) {
    case "Draft":
      return { label: "Continue", href: "/draft-syllabus" };
    case "Pending Review":
      return { label: "View Details", href: "/syllabi-list" };
    case "Approved":
      return { label: "Download PDF", href: "/syllabi-list" };
    case "Revision Needed":
      return { label: "Revise", href: "/draft-syllabus" };
  }
}

// ─── Menu items per status ────────────────────────────────────────────────────

function getMenuItems(status: SyllabiCard["status"]): ActionMenuItem[] {
  const base: ActionMenuItem[] = [
    { type: "item", label: "View Details", icon: Eye },
    { type: "item", label: "Edit", icon: FileEdit },
  ];

  if (status === "Approved") {
    base.push({ type: "item", label: "Download PDF", icon: Download });
  }

  if (status === "Revision Needed") {
    base.push({ type: "item", label: "Revise", icon: RotateCcw });
  }

  base.push(
    { type: "separator" },
    { type: "item", label: "Delete", icon: Trash2, variant: "destructive" },
  );

  return base;
}

// ─── SyllabiCardItem ──────────────────────────────────────────────────────────

function SyllabiCardItem({ card }: { card: SyllabiCard }) {
  const action = getCardAction(card.status);
  const menuItems = getMenuItems(card.status);

  return (
    <InteractiveCard variants={cardItem}>
      <Card className="@container/card py-3 gap-5 h-full">
        <CardHeader>
          <CardDescription>
            <CourseCodeBadge code={card.courseCode} color={card.color} />
          </CardDescription>
          <CardAction>
            <ActionMenu items={menuItems} triggerClassName="size-6 -mr-1" />
          </CardAction>
          <CardTitle
            title={card.title}
            className="text-base font-semibold tabular-nums @[250px]/card:text-lg truncate cursor-help"
          >
            {card.title}
          </CardTitle>
          <CardDescription className="text-muted-foreground text-xs">
            {card.updatedAt}
          </CardDescription>
        </CardHeader>

        <CardContent className="text-xs">
          <ProgressSummary
            value={card.completion}
            label={<span className="text-foreground">Completion</span>}
            valueClassName={completionColorMap[card.color]}
            progressClassName={progressColorMap[card.color]}
          />
        </CardContent>

        <CardFooter className="flex-row items-center justify-between text-sm">
          <StatusBadge status={card.status} />
          <Button
            variant="ghost"
            size="sm"
            className="font-semibold text-muted-foreground hover:text-primary"
            asChild
          >
            <Link href={action.href}>
              {action.label}
              {card.status === "Draft" && (
                <ArrowRightIcon data-icon="inline-end" className="size-3" />
              )}
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </InteractiveCard>
  );
}

// ─── Animated card grid ───────────────────────────────────────────────────────

function AnimatedCardGrid({
  cards,
  emptyMessage,
}: {
  cards: SyllabiCard[];
  emptyMessage: string;
}) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={emptyMessage + cards.length}
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        exit="exit"
        className="relative grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4"
      >
        {cards.length > 0 ? (
          cards.map((card) => <SyllabiCardItem key={card.id} card={card} />)
        ) : (
          <motion.div
            variants={tabFade}
            className="col-span-full"
          >
            <Empty className="border border-dashed border-border py-8">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FileEdit className="size-4" />
                </EmptyMedia>
                <EmptyTitle>{emptyMessage}</EmptyTitle>
                <EmptyDescription>
                  Start a new syllabus or return later when drafts and reviews
                  are available.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </motion.div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface SyllabiTabsProps {
  cards: SyllabiCard[];
  counts: TabCounts;
}

// ─── SyllabiTabs ─────────────────────────────────────────────────────────────

export function SyllabiTabs({ cards, counts }: SyllabiTabsProps) {
  const drafts = cards.filter((c) => c.status === "Draft");
  const pending = cards.filter((c) => c.status === "Pending Review");

  return (
    <Tabs defaultValue="all">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-foreground">Recent Syllabi</h2>
        <TabsList className="hidden **:data-[slot=badge]:size-5 **:data-[slot=badge]:rounded-full **:data-[slot=badge]:bg-muted-foreground/30 **:data-[slot=badge]:px-1 @4xl/main:flex">
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="drafts">
            Drafts <Badge variant="secondary">{counts.drafts}</Badge>
          </TabsTrigger>
          <TabsTrigger value="pending">
            Pending <Badge variant="secondary">{counts.pending}</Badge>
          </TabsTrigger>
        </TabsList>
      </div>

      {/* All tab */}
      <TabsContent value="all">
        <AnimatedCardGrid cards={cards} emptyMessage="No syllabi." />
      </TabsContent>

      {/* Drafts tab */}
      <TabsContent value="drafts">
        <AnimatedCardGrid cards={drafts} emptyMessage="No draft syllabi." />
      </TabsContent>

      {/* Pending tab */}
      <TabsContent value="pending">
        <AnimatedCardGrid
          cards={pending}
          emptyMessage="No syllabi pending review."
        />
      </TabsContent>
    </Tabs>
  );
}
