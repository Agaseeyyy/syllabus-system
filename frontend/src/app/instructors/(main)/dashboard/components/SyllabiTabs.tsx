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
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge, CourseCodeBadge } from "@/components/status-badge";
import { ActionMenu } from "@/components/action-menu";
import type { ActionMenuItem } from "@/components/action-menu";
import type { SyllabiCard, TabCounts } from "../types";
import { motion, AnimatePresence } from "motion/react";
import { staggerContainer, cardItem, tabFade } from "@/lib/animations";

// ─── Color maps ───────────────────────────────────────────────────────────────

const progressColorMap: Record<SyllabiCard["color"], string> = {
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

const completionColorMap: Record<SyllabiCard["color"], string> = {
  primary: "text-primary",
  "chart-1": "text-chart-1",
  "chart-2": "text-chart-2",
  "chart-3": "text-chart-3",
  "chart-4": "text-chart-4",
  secondary: "text-secondary-foreground",
  destructive: "text-destructive-foreground",
};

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
    <motion.div
      variants={cardItem}
      whileHover={{ y: -2, scale: 1.01 }}
      whileTap={{ scale: 0.99 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <Card className="@container/card py-3 gap-5 h-full">
        <CardHeader>
          <CardDescription>
            <CourseCodeBadge code={card.courseCode} color={card.color} />
          </CardDescription>
          <CardAction>
            <ActionMenu items={menuItems} triggerClassName="size-6 -mr-1" />
          </CardAction>
          <CardTitle
            title={card.courseTitle}
            className="text-base font-semibold tabular-nums @[250px]/card:text-lg truncate cursor-help"
          >
            {card.courseTitle}
          </CardTitle>
          <CardDescription className="text-muted-foreground text-xs">
            {card.updatedAt}
          </CardDescription>
        </CardHeader>

        <CardContent className="text-xs">
          <div className="flex items-center space-y-2">
            <span className="text-foreground">Completion</span>
            <span
              className={`${completionColorMap[card.color]} ml-auto font-medium`}
            >
              {card.completion}%
            </span>
          </div>
          <div className={progressColorMap[card.color]}>
            <Progress value={card.completion} />
          </div>
        </CardContent>

        <Separator />

        <CardFooter className="flex-row items-center justify-between text-sm">
          <StatusBadge status={card.status} />
          <Button
            variant="link"
            size="sm"
            className="font-semibold text-muted-foreground"
            asChild
          >
            <a href={action.href}>
              {action.label}
              {card.status === "Draft" && <ArrowRightIcon className="size-3" />}
            </a>
          </Button>
        </CardFooter>
      </Card>
    </motion.div>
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
          <motion.p
            variants={tabFade}
            className="col-span-full text-sm text-muted-foreground py-8 text-center"
          >
            {emptyMessage}
          </motion.p>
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
