import { Controller } from "react-hook-form";

import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/shared/components/ui/toggle-group";
import {
  CARE_WEEK_ROW_TYPE,
  NORMAL_ROW_TYPE,
  ROW_TYPE_FIELD,
} from "@/modules/syllabus/lib/constants/loop";
import type { SectionControl, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";

type CareWeekToggleProps = {
  control: SectionControl;
  sectionId: string;
  rowIndex: number;
};

export function CareWeekToggle({
  control,
  sectionId,
  rowIndex,
}: CareWeekToggleProps) {
  const name =
    `contents.${sectionId}.${rowIndex}.${ROW_TYPE_FIELD}` as SyllabusPath;

  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={String(field.value || NORMAL_ROW_TYPE)}
          onValueChange={(value) => {
            if (value) field.onChange(value);
          }}
          aria-label="Teaching-learning matrix row type"
        >
          <ToggleGroupItem value={NORMAL_ROW_TYPE}>
            Normal week
          </ToggleGroupItem>
          <ToggleGroupItem value={CARE_WEEK_ROW_TYPE}>
            Care week
          </ToggleGroupItem>
        </ToggleGroup>
      )}
    />
  );
}
