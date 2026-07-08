"use client";

import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import { StepLabel } from "./step-label";

export function YearLevelPicker({
  yearLevel,
  onYearLevelChange,
}: {
  yearLevel: number;
  onYearLevelChange: (value: number) => void;
}) {
  return (
    <div>
      <StepLabel index={3}>Select Year Level</StepLabel>
      <ToggleGroup
        type="single"
        value={String(yearLevel)}
        onValueChange={(value) => {
          if (value) onYearLevelChange(Number(value));
        }}
      >
        {[1, 2, 3, 4].map((level) => (
          <ToggleGroupItem key={level} value={String(level)} variant="outline">
            Year {level}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
