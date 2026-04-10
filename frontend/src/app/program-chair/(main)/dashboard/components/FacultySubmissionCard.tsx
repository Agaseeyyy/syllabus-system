"use client";

import { motion } from "motion/react";
import { cardItem, staggerContainer } from "@/lib/animations";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardAction,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ProgramChairFacultyIdentity } from "@/components/program-chair-faculty-identity";
import { ProgramChairSubmissionProgress } from "@/components/program-chair-submission-progress";
import Link from "next/link";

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
    <motion.div
      variants={cardItem}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="h-full"
    >
      <Card className="h-full flex flex-col">
        <CardHeader>
          <CardTitle className="text-base font-semibold text-foreground">
            Faculty Submission Progress
          </CardTitle>
          <CardAction>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-primary hover:text-primary/80 font-medium px-0"
              asChild
            >
              <Link href="/program-chair/faculty">View All</Link>
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="flex-1 flex flex-col gap-0 pb-4">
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
        </CardContent>
      </Card>
    </motion.div>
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
        completed={member.submissionPercentage === 0 ? 0 : Math.round((member.submissionPercentage / 100) * member.coursesAssigned)}
        total={member.coursesAssigned}
        percentage={member.submissionPercentage}
        progressClassName="h-1.5"
      />
    </motion.div>
  );
}
