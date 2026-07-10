"use client";

import { useState } from "react";
import { GraduationCap, PlusIcon } from "lucide-react";

import { CurriculumCreateDialog } from "@/modules/courses/components/curriculum-create-dialog";
import type { CurriculumOption } from "@/modules/courses/types/curriculum";
import { Button } from "@/shared/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

interface AdminCurriculaViewProps {
  curricula: CurriculumOption[];
}

export function AdminCurriculaView({ curricula }: AdminCurriculaViewProps) {
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Curricula</h1>
          <p className="text-muted-foreground">
            Manage the curricula used to organize courses.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <PlusIcon className="mr-2 size-4" />
          New Curriculum
        </Button>
      </div>

      {curricula.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-12 text-center">
          <GraduationCap className="size-8 text-muted-foreground" />
          <p className="text-muted-foreground">No curricula yet.</p>
          <Button variant="outline" onClick={() => setCreateOpen(true)}>
            Create the first curriculum
          </Button>
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="w-32 text-right">Courses</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {curricula.map((curriculum) => (
                <TableRow key={curriculum.id}>
                  <TableCell className="font-medium">
                    {curriculum.name}
                  </TableCell>
                  <TableCell className="text-right">
                    {curriculum._count?.courses ?? 0}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <CurriculumCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
      />
    </div>
  );
}
