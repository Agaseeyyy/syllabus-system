"use client";

import { SelectableCard } from "@/shared/components/branding/selectable-card";
import { SEMESTERS } from "@/modules/syllabus/lib/constants/academic";
import type { SemesterValue } from "@/modules/syllabus/types/wizard";
import { StepLabel } from "./step-label";

export function SemesterPicker({
  semester,
  onSemesterChange,
}: {
  semester: SemesterValue;
  onSemesterChange: (value: SemesterValue) => void;
}) {
  return (
    <div>
      <StepLabel index={2}>Select Semester</StepLabel>
      <div className="grid gap-3 sm:grid-cols-3">
        {SEMESTERS.map((item) => (
          <SelectableCard
            key={item.value}
            active={semester === item.value}
            title={item.label}
            description={item.range}
            className="items-center p-5 text-center"
            onSelect={() => onSemesterChange(item.value)}
          />
        ))}
      </div>
    </div>
  );
}
