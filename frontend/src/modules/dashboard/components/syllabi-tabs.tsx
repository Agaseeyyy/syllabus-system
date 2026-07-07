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
} from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { StatusBadge, CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { ActionMenu } from "@/shared/components/misc/action-menu";
import type { ActionMenuItem } from "@/shared/components/misc/action-menu";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { ProgressSummary } from "@/shared/components/data-display/progress-summary";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import type { SyllabiCard, TabCounts } from "@/modules/dashboard/types";
import { completionColorMap, progressColorMap } from "@/modules/dashboard/types";
import { motion, AnimatePresence } from "motion/react";
import { staggerContainer, cardItem, tabFade } from "@/shared/lib/animations";
import Link from "next/link";
import { useRouter } from "next/navigation";

// ─── Action label per status ──────────────────────────────────────────────────

function getCardAction(
  status: SyllabiCard["status"],
  id: string,
): {
  label: string;
  href: string;
} {
  switch (status) {
    case "Draft":
      return { label: "Continue", href: `/instructors/syllabi-list/${id}` };
    case "Pending Review":
      return { label: "View Details", href: `/instructors/syllabi-list/${id}` };
    case "Approved":
      return { label: "Download PDF", href: "/syllabi-list" };
    case "Revision Needed":
      return { label: "Revise", href: `/instructors/draft-syllabus/${id}` };
  }
}

// ─── Menu items per status ────────────────────────────────────────────────────

function getMenuItems(
  status: SyllabiCard["status"],
  id: string,
): ActionMenuItem[] {
  const router = useRouter();
  const base: ActionMenuItem[] = [
    {
      type: "item",
      label: "View Details",
      icon: Eye,
      onClick: () => router.push(`/instructors/syllabi-list/${id}`),
    },
    {
      type: "item",
      label: "Edit",
      icon: FileEdit,
      onClick: () => router.push(`/instructors/syllabi-list/${id}`),
    },
  ];

  if (status === "Approved") {
    base.push({ type: "item", label: "Download PDF", icon: Download });
  }

  if (status === "Revision Needed") {
    base.push({
      type: "item",
      label: "Revise",
      icon: RotateCcw,
      onClick: () => router.push(`/instructors/syllabi-list/${id}`),
    });
  }

  return base;
}

// ─── SyllabiCardItem ──────────────────────────────────────────────────────────

function SyllabiCardItem({ card }: { card: SyllabiCard }) {
  const action = getCardAction(card.status, card.id);
  const menuItems = getMenuItems(card.status, card.id);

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
            className="text-base font-semibold tabular-nums fluid-md truncate cursor-help"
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
          <motion.div variants={tabFade} className="col-span-full">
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
