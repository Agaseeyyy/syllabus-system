"use client";

import { motion } from "motion/react";
import { sectionStagger, fadeSlideUp } from "@/shared/lib/animations";
import type { ReactNode } from "react";

// ─── Animated layout wrapper for the dashboard page ───────────────────────────

interface DashboardAnimatedLayoutProps {
  quickActions: ReactNode;
  syllabiTabs: ReactNode;
}

export function InstructorDashboardAnimatedLayout({
  quickActions,
  syllabiTabs,
}: DashboardAnimatedLayoutProps) {
  return (
    <motion.div
      className="flex flex-col gap-6"
      variants={sectionStagger}
      initial="hidden"
      animate="visible"
    >
      <motion.section className="flex flex-col gap-3" variants={fadeSlideUp}>
        <h1 className="text-lg font-bold text-foreground">Quick Actions</h1>
        {quickActions}
      </motion.section>

      <motion.section variants={fadeSlideUp}>{syllabiTabs}</motion.section>
    </motion.div>
  );
}
