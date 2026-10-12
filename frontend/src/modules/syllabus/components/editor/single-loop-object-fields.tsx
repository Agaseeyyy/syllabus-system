import { Plus } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Empty, EmptyDescription } from "@/shared/components/ui/empty";
import { LoopRowFields } from "./loop-row-fields";
import type { LoopRowsProps } from "@/modules/syllabus/types/syllabus-section";

type SingleLoopObjectFieldsProps = LoopRowsProps & {
  onAddRow: () => void;
  visibleFieldNames?: string[];
};

export function SingleLoopObjectFields({
  section,
  control,
  rows,
  onAddRow,
  visibleFieldNames,
  choiceCatalogs,
  choiceDisabled,
}: SingleLoopObjectFieldsProps) {
  if (rows.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <Empty className="min-h-32">
          <EmptyDescription>
            No entry yet. Add the first entry to start this section.
          </EmptyDescription>
        </Empty>
        {!section.hideAddRow ? (
          <Button
            type="button"
            variant="outline" dashed
            onClick={onAddRow}
          >
            <Plus data-icon="inline-start" />
            Add entry
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <LoopRowFields
        section={section}
        control={control}
        rowIndex={0}
        visibleFieldNames={visibleFieldNames}
        choiceCatalogs={choiceCatalogs}
        choiceDisabled={choiceDisabled}
      />

      {!section.hideAddRow ? (
        <Button
          type="button"
          variant="outline" dashed
          onClick={onAddRow}
        >
          <Plus data-icon="inline-start" />
          Add entry
        </Button>
      ) : null}
    </div>
  );
}
