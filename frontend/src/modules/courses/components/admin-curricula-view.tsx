"use client";

import { useState } from "react";
import { GraduationCap, PlusIcon, BookOpen, LayoutGrid, List } from "lucide-react";

import { CurriculumCreateDialog } from "@/modules/courses/components/curriculum-create-dialog";
import type { AdminCourse, CurriculumOption } from "@/modules/courses/types/curriculum";
import type { ProgramOption } from "@/modules/courses/types";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import { cn } from "@/shared/lib/utils";

interface AdminCurriculaViewProps {
  courses: AdminCourse[];
  curricula: CurriculumOption[];
  programs: ProgramOption[];
}

export function AdminCurriculaView({ courses, curricula, programs }: AdminCurriculaViewProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Curricula</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Manage academic programs and curriculum course mappings.
          </p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 select-none">
          <div className="flex items-center border rounded-lg p-0.5 bg-card/25 shrink-0">
            <Button
              type="button"
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setViewMode("list")}
              className="h-8 w-8 p-0 rounded-md"
              title="Table View"
            >
              <List className="size-4 text-muted-foreground" />
            </Button>
            <Button
              type="button"
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setViewMode("grid")}
              className="h-8 w-8 p-0 rounded-md"
              title="Grid View"
            >
              <LayoutGrid className="size-4 text-muted-foreground" />
            </Button>
          </div>

          <Button onClick={() => setCreateOpen(true)} className="flex-1 sm:flex-none shadow-sm">
            <PlusIcon className="mr-2 size-4" />
            New Curriculum
          </Button>
        </div>
      </div>

      {curricula.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-16 text-center bg-card/10">
          <div className="rounded-2xl bg-muted/40 p-4 border">
            <GraduationCap className="size-8 text-muted-foreground" />
          </div>
          <div className="max-w-sm">
            <p className="text-sm font-semibold text-foreground">No curricula created</p>
            <p className="text-xs text-muted-foreground mt-1">
              Create a curriculum to assign courses, year levels, and semesters.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)} className="mt-2">
            Create the first curriculum
          </Button>
        </div>
      ) : viewMode === "list" ? (
        <div className="rounded-xl border border-border/60 bg-card/25 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground font-mono text-[10px] uppercase tracking-wider select-none">
                  <th className="px-4 py-3 font-semibold">Curriculum Name</th>
                  <th className="px-4 py-3 font-semibold">Program</th>
                  <th className="px-4 py-3 font-semibold w-[150px]">Courses Mapped</th>
                  <th className="px-4 py-3 font-semibold w-[100px] text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {curricula.map((curriculum) => {
                  const courseCount = curriculum._count?.courses ?? 0;
                  return (
                    <tr
                      key={curriculum.id}
                      className="hover:bg-muted/15 transition-colors group/row"
                    >
                      <td className="px-4 py-3.5 font-semibold text-foreground group-hover/row:text-primary transition-colors">
                        {curriculum.name}
                      </td>
                      <td className="px-4 py-3.5 text-muted-foreground text-xs font-medium">
                        {curriculum.program?.name ?? "N/A"}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-foreground font-bold">
                        {courseCount}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-muted-foreground bg-muted/50 px-2 py-0.5 rounded border border-border/50">
                          ACTIVE
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {curricula.map((curriculum) => {
            const courseCount = curriculum._count?.courses ?? 0;

            return (
              <Card
                key={curriculum.id}
                className={cn(
                  "relative overflow-hidden group/card bg-card/40 border transition-all duration-300",
                  "hover:-translate-y-1 hover:border-primary/20 hover:shadow-md hover:bg-card/60"
                )}
              >
                <CardContent className="p-6 flex flex-col justify-between h-full min-h-[160px]">
                  {/* Decorative icon squircle */}
                  <div className="flex items-start justify-between">
                    <div className="rounded-xl bg-primary/5 text-primary size-10 flex items-center justify-center border border-primary/10 transition-colors group-hover/card:bg-primary/10">
                      <BookOpen className="size-5" />
                    </div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground bg-muted/50 px-2 py-0.5 rounded border border-border/50">
                      ACTIVE
                    </span>
                  </div>

                  <div className="mt-4">
                    <h3 className="font-semibold text-base tracking-tight text-foreground group-hover/card:text-primary transition-colors">
                      {curriculum.name}
                    </h3>
                    {curriculum.program ? (
                      <p className="text-xs text-muted-foreground mt-1">
                        Program: {curriculum.program.name}
                      </p>
                    ) : null}
                  </div>

                  {/* Course count metrics display */}
                  <div className="mt-6 flex items-baseline gap-2 pt-4 border-t border-border/50">
                    <span className="text-3xl font-bold tracking-tight text-foreground font-sans">
                      {courseCount}
                    </span>
                    <span className="text-xs text-muted-foreground font-medium">
                      {courseCount === 1 ? "course mapped" : "courses mapped"}
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <CurriculumCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        courses={courses}
        programs={programs}
      />
    </div>
  );
}

