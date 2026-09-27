"use client";

import { useState, useTransition } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { updateUserProgram } from "@/modules/dashboard/actions/update-user-program.action";

// Radix Select forbids an empty-string item value, so "no program" needs a sentinel.
const NO_PROGRAM = "__none__";

type ProgramChoice = { id: string; name: string };

export function ProgramSelect({
  userId,
  currentProgramId,
  programs,
}: {
  userId: string;
  currentProgramId: string | null;
  programs: ProgramChoice[];
}) {
  const [programId, setProgramId] = useState(currentProgramId ?? NO_PROGRAM);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleChange(next: string) {
    setProgramId(next);
    setError(null);
    startTransition(async () => {
      const result = await updateUserProgram(userId, next === NO_PROGRAM ? null : next);
      if (!result.ok) {
        setProgramId(currentProgramId ?? NO_PROGRAM);
        setError(result.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <Select value={programId} onValueChange={handleChange} disabled={isPending}>
        <SelectTrigger className="h-8 w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_PROGRAM}>Unassigned</SelectItem>
          {programs.map((program) => (
            <SelectItem key={program.id} value={program.id}>
              {program.id}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : null}
    </div>
  );
}
