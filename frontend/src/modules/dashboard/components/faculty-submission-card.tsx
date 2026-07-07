"use client";

import { cardItem, staggerContainer } from "@/shared/lib/animations";
import { Button } from "@/shared/components/ui/button";
import { ProgramChairFacultyIdentity } from "@/shared/components/misc/program-chair-faculty-identity";
import { ProgramChairSubmissionProgress } from "@/shared/components/misc/program-chair-submission-progress";
import Link from "next/link";
import { ProgramChairDashboardCard } from "./program-chair-dashboard-card";
import { motion } from "motion/react";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface FacultyMember {
  id: string;
  name: string;
  initials: string;
  coursesAssigned: number;
  submissionPercentage: number;
}

interface FacultySubmissionCardProps {
  faculty?: FacultyMember[];
}

// ─── Default mock data ────────────────────────────────────────────────────────

const DEFAULT_FACULTY: FacultyMember[] = [
  {
    id: "1",
    name: "Dr. R. Alcantara",
    initials: "RA",
    coursesAssigned: 4,
    submissionPercentage: 100,
  },
  {
    id: "2",
    name: "Prof. M. Cruz",
    initials: "MC",
    coursesAssigned: 3,
    submissionPercentage: 66,
  },
  {
    id: "3",
    name: "Prof. J. Santos",
    initials: "JS",
    coursesAssigned: 5,
    submissionPercentage: 40,
  },
  {
    id: "4",
    name: "Prof. A. David",
    initials: "AD",
    coursesAssigned: 2,
    submissionPercentage: 0,
  },
  {
    id: "5",
    name: "Prof. G. Lim",
    initials: "GL",
    coursesAssigned: 3,
    submissionPercentage: 100,
  },
];

// ─── Component ────────────────────────────────────────────────────────────────

export function FacultySubmissionCard({
  faculty = DEFAULT_FACULTY,
}: FacultySubmissionCardProps) {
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
    </ProgramChairDashboardCard>
  );
}

function FacultySubmissionRow({ member }: { member: FacultyMember }) {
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
