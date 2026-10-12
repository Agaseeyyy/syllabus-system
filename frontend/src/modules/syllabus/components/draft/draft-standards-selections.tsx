"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { ListChecks } from "lucide-react";
import { COURSE_SDG_SELECTION, COURSE_SDG_IDS, readSdgIds } from "@syllabus-system/shared";
import { CourseSdgSuggestions } from "./course-sdg-suggestions";
import { Button } from "@/shared/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/components/ui/sheet";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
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
import { StandardChoiceFields } from "../create-syllabus/standard-choice-fields";
import { updateSyllabusSelections } from "../../actions/update-syllabus.action";
import { requestSdgSuggestions } from "../../actions/sdg-suggestions.action";
import type { SyllabusDraft } from "../../types/syllabus";
import type { SyllabusDraftFormValues } from "../../types/wizard";

export function DraftStandardsSelections({
  syllabi,
  form,
  disabled,
}: {
  syllabi: SyllabusDraft;
  form: UseFormReturn<SyllabusDraftFormValues>;
  disabled: boolean;
}) {
  const context = syllabi.standardsContext;
  const [open, setOpen] = useState(false);
  const [outcomeIds, setOutcomeIds] = useState(syllabi.selectedProgramOutcomeIds ?? []);
  const [choices, setChoices] = useState(syllabi.choiceSelections ?? {});
  const [openedRevision, setOpenedRevision] = useState(syllabi.standardsRevision ?? undefined);
  const [pending, startTransition] = useTransition();
  const [suggestionsPending, startSuggestion] = useTransition();
  const [suggestions, setSuggestions] = useState<{ id: string; reason: string }[]>([]);
  const [suggestionError, setSuggestionError] = useState<string>();
  const [suggestionAttempted, setSuggestionAttempted] = useState(false);
  const automaticAttempt = useRef(false);
  const sdgCatalog = context?.choiceCatalogs.find(catalog => catalog.key === "sdg");
  const courseSdgIds = choices[COURSE_SDG_SELECTION] ?? readSdgIds(syllabi.contents[COURSE_SDG_IDS]);
  function suggest() {
    setSuggestionAttempted(true);
    startSuggestion(async () => {
      setSuggestionError(undefined);
      setSuggestions([]);
      const result = await requestSdgSuggestions(syllabi.id, form.getValues("contents"));
      if (result.ok) setSuggestions(result.suggestions);
      else setSuggestionError(result.error);
    });
  }
  useEffect(() => {
    if (!sdgCatalog || courseSdgIds.length || disabled || automaticAttempt.current) return;
    automaticAttempt.current = true;
    suggest();
    // One automatic request per editor session; manual retry uses current form values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(sdgCatalog), courseSdgIds.length, disabled]);
  const router = useRouter();
  if (!context?.templateId) return null;
  const requiredChoicesSelected = context.choiceCatalogs.every((catalog) =>
    catalog.requiredFields.every((field) => (choices[field]?.length ?? 0) > 0),
  );
  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setOutcomeIds(syllabi.selectedProgramOutcomeIds ?? []);
          setChoices(syllabi.choiceSelections ?? {});
          setOpenedRevision(syllabi.standardsRevision ?? undefined);
        }
        setOpen(nextOpen);
      }}
    >
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled} title="Program outcomes and selection lists">
          <ListChecks data-icon="inline-start" />
          Selections
        </Button>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>Program outcomes and choices</SheetTitle>
          <SheetDescription>
            Choose outcomes with their linked PIs and standardized values. Removing an outcome
            removes its authored row cells. Other authored content is saved with this change.
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-4">
          {syllabi.standardsReadiness?.length ? (
            <Alert variant="destructive">
              <AlertTitle>Standards need attention</AlertTitle>
              <AlertDescription>{syllabi.standardsReadiness.join(" ")}</AlertDescription>
            </Alert>
          ) : null}
          <FieldSet disabled={pending}>
            <FieldLegend>Program outcomes</FieldLegend>
            <FieldGroup data-slot="checkbox-group">
              {context.outcomes.map((outcome) => (
                <Field key={outcome.id} orientation="horizontal">
                  <Checkbox
                    id={`draft-outcome-${outcome.id}`}
                    checked={outcomeIds.includes(outcome.id)}
                    onCheckedChange={(checked) =>
                      setOutcomeIds(
                        checked === true
                          ? [...outcomeIds, outcome.id]
                          : outcomeIds.filter((id) => id !== outcome.id),
                      )
                    }
                  />
                  <FieldContent>
                    <FieldLabel htmlFor={`draft-outcome-${outcome.id}`}>
                      <FieldTitle>
                        {outcome.code}: {outcome.text}
                      </FieldTitle>
                    </FieldLabel>
                    {outcome.indicators.map((indicator) => (
                      <p key={indicator.id} className="text-xs text-muted-foreground">
                        {indicator.code}: {indicator.text}
                      </p>
                    ))}
                    {outcomeIds.includes(outcome.id) && (
                      <p className="text-xs text-muted-foreground">
                        Displays as PO{outcomeIds.indexOf(outcome.id) + 1}.
                      </p>
                    )}
                  </FieldContent>
                </Field>
              ))}
            </FieldGroup>
          </FieldSet>
          <StandardChoiceFields
            catalogs={context.choiceCatalogs}
            selections={choices}
            onChange={(fieldName, ids) =>
              setChoices((current) => ({ ...current, [fieldName]: ids }))
            }
            disabled={pending}
          />
          {sdgCatalog && (
            <CourseSdgSuggestions catalog={sdgCatalog} selected={courseSdgIds}
              suggestions={suggestions} error={suggestionError} pending={suggestionsPending}
              attempted={suggestionAttempted} onSuggest={suggest}
              onAccept={(fieldName, ids) => setChoices(current => ({ ...current, [fieldName]: ids }))}
              disabled={disabled || pending} />
          )}
          {outcomeIds.some((id) => !context.outcomes.some((outcome) => outcome.id === id)) && (
            <Alert variant="destructive">
              <AlertTitle>A selected outcome was removed</AlertTitle>
              <AlertDescription>
                Review the current outcomes, then clear removed selections.
              </AlertDescription>
              <Button
                variant="outline"
                onClick={() =>
                  setOutcomeIds(
                    outcomeIds.filter((id) =>
                      context.outcomes.some((outcome) => outcome.id === id),
                    ),
                  )
                }
              >
                Clear removed outcomes
              </Button>
            </Alert>
          )}
          {Object.entries(choices).some(([fieldName, ids]) => {
            const catalog = context.choiceCatalogs.find((item) =>
              item.fieldNames.includes(fieldName),
            );
            return ids.some(
              (id) => !catalog?.options.some((option) => option.id === id && !option.archived),
            );
          }) && (
            <Alert variant="destructive">
              <AlertTitle>A selected choice is unavailable</AlertTitle>
              <AlertDescription>
                Review the current lists and clear removed or archived choices.
              </AlertDescription>
              <Button
                variant="outline"
                disabled={pending}
                onClick={() =>
                  setChoices(
                    Object.fromEntries(
                      Object.entries(choices).map(([fieldName, ids]) => {
                        const catalog = context.choiceCatalogs.find((item) =>
                          item.fieldNames.includes(fieldName),
                        );
                        return [
                          fieldName,
                          ids.filter((id) =>
                            catalog?.options.some((option) => option.id === id && !option.archived),
                          ),
                        ];
                      }),
                    ),
                  )
                }
              >
                Clear unavailable choices
              </Button>
            </Alert>
          )}
        </div>
        <div className="flex justify-end gap-3 border-t p-4">
          <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending || outcomeIds.length === 0 || !requiredChoicesSelected}
            onClick={() =>
              startTransition(async () => {
                const result = await updateSyllabusSelections(
                  syllabi.id,
                  form.getValues("contents"),
                  outcomeIds,
                  choices,
                  openedRevision,
                );
                if (!result.ok) {
                  toast.error(result.error);
                  return;
                }
                form.reset({ ...form.getValues(), contents: result.contents ?? form.getValues("contents") });
                toast.success("Syllabus selections updated.");
                setOpen(false);
                router.refresh();
              })
            }
          >
            {pending ? "Saving…" : "Save selections"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
