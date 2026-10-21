"use client";

import type { ReactNode } from "react";
import { BookOpen, GraduationCap } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

export function ProgramStandardsWorkspace({
  programStandards,
  courseOutcomes,
  programOutcomeCount,
  courseCount,
}: {
  programStandards: ReactNode;
  courseOutcomes?: ReactNode;
  programOutcomeCount: number;
  courseCount: number;
}) {
  if (!courseOutcomes) return programStandards;

  return (
    <Tabs defaultValue="program-outcomes">
      <TabsList className="grid h-auto w-full grid-cols-2">
        <TabsTrigger value="program-outcomes">
          <GraduationCap data-icon="inline-start" />
          Program outcomes
          <Badge variant="secondary">{programOutcomeCount}</Badge>
        </TabsTrigger>
        <TabsTrigger value="course-outcomes">
          <BookOpen data-icon="inline-start" />
          Course outcomes
          <Badge variant="secondary">{courseCount} courses</Badge>
        </TabsTrigger>
      </TabsList>
      <TabsContent forceMount value="program-outcomes" className="data-[state=inactive]:hidden">
        {programStandards}
      </TabsContent>
      <TabsContent forceMount value="course-outcomes" className="data-[state=inactive]:hidden">
        {courseOutcomes}
      </TabsContent>
    </Tabs>
  );
}
