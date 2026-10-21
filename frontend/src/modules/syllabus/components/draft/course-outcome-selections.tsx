"use client";

import { useState, useTransition } from "react";
import type { UseFormReturn } from "react-hook-form";
import { BotIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/shared/components/ui/field";
import { Spinner } from "@/shared/components/ui/spinner";
import { requestCourseOutcomeSuggestions } from "../../actions/course-outcome-suggestions.action";
import type { SyllabusDraftFormValues } from "../../types/wizard";
import type { CourseOutcomeItem, SyllabusLoopRow, TemplateLoop } from "@/shared/types/syllabus";
import { countUnlistedCourseOutcomeRows } from "../../utils/course-outcome-rows";

type CourseOutcomeSelectionsProps = {
  syllabusId: string;
  form: UseFormReturn<SyllabusDraftFormValues>;
  loop: TemplateLoop;
  items: CourseOutcomeItem[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  disabled: boolean;
};

export function CourseOutcomeSelections({
  syllabusId,
  form,
  loop,
  items,
  selectedIds,
  onChange,
  disabled,
}: CourseOutcomeSelectionsProps) {
  const [suggestions, setSuggestions] = useState<{ id: string; reason: string }[]>([]);
  const [error, setError] = useState<string>();
  const [suggesting, startSuggestion] = useTransition();
  const rows = form.getValues("contents")[loop.name];
  const unlistedCount = countUnlistedCourseOutcomeRows({
    loop,
    rows: Array.isArray(rows) ? (rows as SyllabusLoopRow[]) : [],
    items,
  });

  function suggest() {
    startSuggestion(async () => {
      setError(undefined);
      const result = await requestCourseOutcomeSuggestions(
        syllabusId,
        form.getValues("contents"),
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSuggestions(result.suggestions);
      onChange([
        ...selectedIds,
        ...result.suggestions
          .map((suggestion) => suggestion.id)
          .filter((id) => !selectedIds.includes(id)),
      ]);
    });
  }

  return (
    <div className="flex flex-col gap-5 px-4 py-4">
      {unlistedCount > 0 && (
        <Alert variant="destructive">
          <AlertTitle>Current outcomes will be replaced</AlertTitle>
          <AlertDescription>
            {unlistedCount} current {unlistedCount === 1 ? "row is" : "rows are"} not in this
            course&apos;s outcome list and will be replaced.
          </AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Selected outcomes replace this draft&apos;s Course Outcomes section and are renumbered in
          selection order.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || suggesting}
          onClick={suggest}
        >
          {suggesting ? <Spinner data-icon="inline-start" /> : <BotIcon data-icon="inline-start" />}
          {suggesting ? "Suggesting…" : "Suggest outcomes"}
        </Button>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <FieldSet disabled={disabled}>
        <FieldLegend>Course outcomes</FieldLegend>
        <FieldGroup data-slot="checkbox-group">
          {items.map((item) => {
            const isSelected = selectedIds.includes(item.id);
            const suggestion = suggestions.find((entry) => entry.id === item.id);
            return (
              <FieldLabel key={item.id} htmlFor={`draft-course-outcome-${item.id}`}>
                <Field orientation="horizontal" data-checked={isSelected ? "" : undefined}>
                  <Checkbox
                    id={`draft-course-outcome-${item.id}`}
                    checked={isSelected}
                    onCheckedChange={(checked) =>
                      onChange(
                        checked === true
                          ? [...selectedIds, item.id]
                          : selectedIds.filter((id) => id !== item.id),
                      )
                    }
                  />
                  <FieldContent>
                    <FieldTitle>
                      {item.code}: {item.text}
                    </FieldTitle>
                    {isSelected && (
                      <p className="text-xs text-muted-foreground">
                        Displays as CO{selectedIds.indexOf(item.id) + 1}.
                      </p>
                    )}
                    {suggestion && (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        SAM: {suggestion.reason}
                      </p>
                    )}
                  </FieldContent>
                </Field>
              </FieldLabel>
            );
          })}
        </FieldGroup>
      </FieldSet>
    </div>
  );
}
