"use client";

import { FileEdit } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { staggerContainer, tabFade } from "@/shared/utils/animations";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

import type { SyllabiCard } from "@/shared/types/dashboard";
import { SyllabiCardItem } from "./syllabi-card-item";

export function AnimatedCardGrid({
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
