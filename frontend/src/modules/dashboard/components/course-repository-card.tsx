"use client";

import { IconFolderOpen } from "@tabler/icons-react";
import { CardDescription } from "@/shared/components/ui/card";
import { ProgramChairDashboardCard } from "./program-chair-dashboard-card";
import Link from "next/link";

export function CourseRepositoryCard() {
  return (
    <Link href="/program-chair/repository" className="block h-full">
      <ProgramChairDashboardCard
        title="Course Repository"
        hoverScale={1.005}
        cardClassName="cursor-pointer border-border bg-card transition-colors duration-200 hover:border-primary/50"
        contentClassName="px-4 pb-5"
      >
        <div className="flex items-center gap-4">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10">
            <IconFolderOpen className="size-5 text-primary" />
          </div>
          <CardDescription className="text-sm text-muted-foreground">
            Access master syllabi files
          </CardDescription>
        </div>
      </ProgramChairDashboardCard>
    </Link>
  );
}
