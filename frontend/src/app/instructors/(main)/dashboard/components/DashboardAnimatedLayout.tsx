"use client";

import { motion } from "motion/react";
import { sectionStagger, fadeSlideUp } from "@/lib/animations";
import type { ReactNode } from "react";

// ─── Animated layout wrapper for the dashboard page ───────────────────────────
// "use client" boundary so page.tsx stays a pure Server Component.
// Children are passed as RSC-rendered nodes — we wrap each one with a
// motion.section for the staggered fade-slide-up entrance.

interface DashboardAnimatedLayoutProps {
  quickActions: ReactNode;
  syllabiTabs: ReactNode;
}

export function DashboardAnimatedLayout({
  quickActions,
  syllabiTabs,
}: DashboardAnimatedLayoutProps) {
  return (
    <motion.div
      className="flex flex-col gap-6 px-4 lg:px-6 md:py-6 mt-6"
      variants={sectionStagger}
      initial="hidden"
      animate="visible"
    >
      <motion.section className="flex flex-col gap-3" variants={fadeSlideUp}>
        <h1 className="text-lg font-bold text-foreground">Quick Actions</h1>
        {quickActions}
      </motion.section>

      <motion.section variants={fadeSlideUp}>
        {syllabiTabs}
      </motion.section>
    </motion.div>
  );
}
