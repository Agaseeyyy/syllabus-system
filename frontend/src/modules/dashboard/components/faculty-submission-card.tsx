"use client";

import { cardItem, staggerContainer } from "@/shared/utils/animations";
import { Button } from "@/shared/components/ui/button";
import { ProgramChairFacultyIdentity } from "@/modules/dashboard/components/program-chair-faculty-identity";
import { ProgramChairSubmissionProgress } from "@/modules/dashboard/components/program-chair-submission-progress";
import Link from "next/link";
import { ProgramChairDashboardCard } from "./program-chair-dashboard-card";
import { motion } from "motion/react";
import type { FacultySubmissionMember } from "../data/get-program-chair-dashboard";

// ─── Types ────────────────────────────────────────────────────────────────────

interface FacultySubmissionCardProps {
  faculty?: FacultySubmissionMember[];
}

// ─── Component ────────────────────────────────────────────────────────────────

export function FacultySubmissionCard({ faculty }: FacultySubmissionCardProps) {
  return (
    <ProgramChairDashboardCard
      title="Faculty Submission Progress"
      action={
        <Button
          variant="ghost"
          className="px-0 text-xs font-medium text-primary hover:text-primary/80"
          asChild
        >
          <Link href="/program-chair/faculty">View All</Link>
        </Button>
      }
      contentClassName="flex flex-1 flex-col gap-0 pb-4"
    >
      {faculty && faculty.length > 0 ? (
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="flex flex-col divide-y divide-border"
        >
          {faculty.map((member) => (
            <FacultySubmissionRow key={member.id} member={member} />
          ))}
        </motion.div>
      ) : (
        <div className="flex flex-1 items-center justify-center">
          <p className="text-sm text-muted-foreground">
            No faculty data available.
          </p>
        </div>
      )}
    </ProgramChairDashboardCard>
  );
}

function FacultySubmissionRow({ member }: { member: FacultySubmissionMember }) {
  return (
    <motion.div
      variants={cardItem}
      className="flex flex-col gap-2 py-3 first:pt-0"
    >
      <ProgramChairFacultyIdentity
        initials={member.initials}
        name={member.name}
        secondaryText={`${member.coursesAssigned} Course${member.coursesAssigned !== 1 ? "s" : ""} Assigned`}
        avatarClassName="size-8"
      />
      <ProgramChairSubmissionProgress
        completed={
          member.submissionPercentage === 0
            ? 0
            : Math.round(
                (member.submissionPercentage / 100) * member.coursesAssigned,
              )
        }
        total={member.coursesAssigned}
        percentage={member.submissionPercentage}
        progressClassName="h-1.5"
      />
    </motion.div>
  );
}
