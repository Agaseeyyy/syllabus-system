"use client";

import { motion } from "motion/react";
import { staggerContainer, cardItem } from "@/shared/utils/animations";

interface ReviewQueueAnimatedLayoutProps {
  stats: React.ReactNode;
  table: React.ReactNode;
}

export function ReviewQueueAnimatedLayout({
  stats,
  table,
}: ReviewQueueAnimatedLayoutProps) {
  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="flex flex-col gap-4"
    >
      <motion.div variants={cardItem}>{stats}</motion.div>
      <motion.div variants={cardItem}>{table}</motion.div>
    </motion.div>
  );
}
