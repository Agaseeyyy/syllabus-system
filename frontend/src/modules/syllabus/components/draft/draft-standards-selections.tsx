"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { ListChecks } from "lucide-react";
import { COURSE_SDG_SELECTION, COURSE_SDG_MAPPING, readSdgMapping } from "@syllabus-system/shared";
import { Button } from "@/shared/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetTrigger,
} from "@/shared/components/ui/sheet";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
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
import type { SyllabusDraft } from "../../types/syllabus";
import type { SyllabusDraftFormValues } from "../../types/wizard";

export function DraftStandardsSelections({
  syllabi,
  form,
  disabled,
  open,
  onOpenChange,
  suggestedSdgIds,
  currentUpdatedAt,
  onUpdatedAtChange,
  drainInflightSaves,
}: {
  syllabi: SyllabusDraft;
  form: UseFormReturn<SyllabusDraftFormValues>;
  disabled: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  suggestedSdgIds?: string[];
  currentUpdatedAt?: string;
  onUpdatedAtChange?: (newUpdatedAt: string) => void;
  drainInflightSaves?: () => Promise<string | void>;
}) {
  const context = syllabi.standardsContext;
  const [outcomeIds, setOutcomeIds] = useState(syllabi.selectedProgramOutcomeIds ?? []);
  const [choices, setChoices] = useState(syllabi.choiceSelections ?? {});
  const [openedRevision, setOpenedRevision] = useState(syllabi.standardsRevision ?? undefined);
  const [activeTab, setActiveTab] = useState("outcomes");
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    if (!open) return;
    setOutcomeIds(syllabi.selectedProgramOutcomeIds ?? []);
    const contents = form.getValues("contents");
    const mapping = readSdgMapping(contents[COURSE_SDG_MAPPING]);
    const currentSdgIds =
      mapping &&
      (syllabi.template?.structure?.variables ?? []).some(
        (field) => field.binding === "sdg_focus" && contents[field.name] === mapping.content,
      )
        ? mapping.ids
        : [];
    setChoices({
      ...syllabi.choiceSelections,
      ...(currentSdgIds.length ? { [COURSE_SDG_SELECTION]: currentSdgIds } : {}),
      ...(suggestedSdgIds ? { [COURSE_SDG_SELECTION]: suggestedSdgIds } : {}),
    });
    setOpenedRevision(syllabi.standardsRevision ?? undefined);
    setActiveTab(suggestedSdgIds && context?.choiceCatalogs.length ? "choices" : "outcomes");
    // Capture a fresh review snapshot on opening; background refreshes must not reset unsaved choices.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, suggestedSdgIds]);
  const router = useRouter();
  if (!context?.templateId) return null;
  const requiredChoicesSelected = context.choiceCatalogs.every((catalog) =>
    catalog.requiredFields.every((field) => (choices[field]?.length ?? 0) > 0),
  );
  const hasSdgChoices = context.choiceCatalogs.some((catalog) =>
    catalog.fieldNames.includes(COURSE_SDG_SELECTION),
  );
  const selectedChoiceCount = context.choiceCatalogs.reduce(
    (total, catalog) =>
      total + catalog.fieldNames.reduce((count, name) => count + (choices[name]?.length ?? 0), 0),
    0,
  );
  const choiceCatalogs = [...context.choiceCatalogs].sort(
    (left, right) =>
      Number(right.fieldNames.includes(COURSE_SDG_SELECTION)) -
      Number(left.fieldNames.includes(COURSE_SDG_SELECTION)),
  );
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          title="Program outcomes and selection lists"
        >
          <ListChecks data-icon="inline-start" />
          Selections
        </Button>
      </SheetTrigger>
      <SheetContent className="flex min-h-0 flex-col data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 pr-8">
            <SheetHeader>
              <SheetTitle>Syllabus selections</SheetTitle>
              <SheetDescription>
                Choose program outcomes and course-wide values. Your changes are saved together.
              </SheetDescription>
            </SheetHeader>
          </div>
          <Tabs value={activeTab} onValueChange={setActiveTab} className="min-h-0 flex-1">
            <div className="shrink-0 border-b px-5 pb-4">
              <TabsList className="w-full" aria-label="Selection categories">
                <TabsTrigger value="outcomes">
                  Program outcomes{" "}
                  <Badge variant="secondary" size="sm">
                    {outcomeIds.length}
                  </Badge>
                </TabsTrigger>
                {context.choiceCatalogs.length > 0 && (
                  <TabsTrigger value="choices">
                    {hasSdgChoices ? "SDGs & choices" : "Other choices"}
                    <Badge variant="secondary" size="sm">
                      {selectedChoiceCount}
                    </Badge>
                  </TabsTrigger>
                )}
              </TabsList>
            </div>
            <TabsContent value="outcomes" className="min-h-0 overflow-y-auto">
              <div className="flex flex-col gap-5 px-4 py-4">
                {syllabi.standardsReadiness?.length ? (
                  <Alert variant="destructive">
                    <AlertTitle>Standards need attention</AlertTitle>
                    <AlertDescription>{syllabi.standardsReadiness.join(" ")}</AlertDescription>
                  </Alert>
                ) : null}
                <FieldSet disabled={pending}>
                  <FieldLegend>Program outcomes</FieldLegend>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Linked PIs are included automatically. Removing an outcome removes its authored
                    row cells.
                  </p>
                  <FieldGroup data-slot="checkbox-group">
                    {context.outcomes.map((outcome) => (
                      <FieldLabel key={outcome.id} htmlFor={`draft-outcome-${outcome.id}`}>
                        <Field
                          orientation="horizontal"
                          data-checked={outcomeIds.includes(outcome.id) ? "" : undefined}
                        >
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
                            <FieldTitle>
                              {outcome.code}: {outcome.text}
                            </FieldTitle>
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
                      </FieldLabel>
                    ))}
                  </FieldGroup>
                </FieldSet>
                {outcomeIds.some(
                  (id) => !context.outcomes.some((outcome) => outcome.id === id),
                ) && (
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
              </div>
            </TabsContent>
            <TabsContent value="choices" className="min-h-0 overflow-y-auto">
              <div className="flex flex-col gap-5 px-4 py-4">
                <StandardChoiceFields
                  catalogs={choiceCatalogs}
                  selections={choices}
                  onChange={(fieldName, ids) =>
                    setChoices((current) => ({ ...current, [fieldName]: ids }))
                  }
                  disabled={pending}
                />
                {Object.entries(choices).some(([fieldName, ids]) => {
                  const catalog = context.choiceCatalogs.find((item) =>
                    item.fieldNames.includes(fieldName),
                  );
                  return ids.some(
                    (id) =>
                      !catalog?.options.some((option) => option.id === id && !option.archived),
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
                                  catalog?.options.some(
                                    (option) => option.id === id && !option.archived,
                                  ),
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
            </TabsContent>
          </Tabs>
          <div className="shrink-0 border-t">
            <SheetFooter className="flex-row items-center justify-end">
              <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                disabled={pending || outcomeIds.length === 0 || !requiredChoicesSelected}
                onClick={() =>
                  startTransition(async () => {
                    // A selections write patches the whole draft, so it must carry the same
                    // baseline autosave uses; drain first to avoid racing an in-flight save.
                    const drained = await drainInflightSaves?.();
                    const result = await updateSyllabusSelections(
                      syllabi.id,
                      form.getValues("contents"),
                      outcomeIds,
                      choices,
                      openedRevision,
                      drained || currentUpdatedAt,
                    );
                    if (!result.ok) {
                      toast.error(result.error);
                      return;
                    }
                    if (result.updatedAt) onUpdatedAtChange?.(result.updatedAt);
                    form.reset({
                      ...form.getValues(),
                      contents: result.contents ?? form.getValues("contents"),
                    });
                    toast.success("Syllabus selections updated.");
                    onOpenChange(false);
                    router.refresh();
                  })
                }
              >
                {pending ? "Saving…" : "Save selections"}
              </Button>
            </SheetFooter>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
