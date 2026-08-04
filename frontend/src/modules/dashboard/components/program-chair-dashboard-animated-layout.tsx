"use client";

import { motion } from "motion/react";
import { staggerContainer, cardItem, fadeSlideUp } from "@/shared/utils/animations";

interface DashboardAnimatedLayoutProps {
  repositoryCard: React.ReactNode;
  complianceCard: React.ReactNode;
  facultyCard: React.ReactNode;
  revisionsTable: React.ReactNode;
}

export function ProgramChairDashboardAnimatedLayout({
  repositoryCard,
  complianceCard,
  facultyCard,
  revisionsTable,
}: DashboardAnimatedLayoutProps) {
  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="flex flex-col gap-4"
    >
      {/* Top: Course Repository Banner */}
      <motion.div variants={cardItem}>{repositoryCard}</motion.div>

      {/* Middle: 2-column grid — Compliance + Faculty */}
      <motion.div
        variants={fadeSlideUp}
        className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2"
      >
        {complianceCard}
        {facultyCard}
      </motion.div>

      {/* Bottom: Recent Revisions Table */}
      <motion.div variants={cardItem}>{revisionsTable}</motion.div>
    </motion.div>
  );
}
