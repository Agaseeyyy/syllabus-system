"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Badge } from "@/shared/components/ui/badge";
import { Separator } from "@/shared/components/ui/separator";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { cn } from "@/shared/utils/utils";
import { saveProgramStandards } from "../actions/save-standards.action";
import type { ProgramStandards, ProgramStandardOutcome } from "../types/standards";

export function ProgramStandardsEditor({
  name,
  standards,
  canEditChair,
  canEditOutcomes,
  showHeading = true,
}: {
  name: string;
  standards: ProgramStandards;
  canEditChair: boolean;
  canEditOutcomes: boolean;
  showHeading?: boolean;
}) {
  const [draft, setDraft] = useState(standards);
  const [selectedOutcomeId, setSelectedOutcomeId] = useState(standards.outcomes[0]?.id ?? "");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const selectedOutcome =
    draft.outcomes.find((outcome) => outcome.id === selectedOutcomeId) ?? draft.outcomes[0];
  const selectedOutcomeIndex = selectedOutcome
    ? draft.outcomes.findIndex((outcome) => outcome.id === selectedOutcome.id)
    : -1;

  function updateOutcome(id: string, change: Partial<ProgramStandardOutcome>) {
    setDraft((current) => ({
      ...current,
      outcomes: current.outcomes.map((outcome) =>
        outcome.id === id ? { ...outcome, ...change } : outcome,
      ),
    }));
  }

  function save() {
    startTransition(async () => {
      const result = await saveProgramStandards(draft);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        canEditOutcomes
          ? `Saved ${name} standards. Editable drafts use these values.`
          : `Saved ${name} program chair signatory.`,
      );
      router.refresh();
    });
  }

  function addOutcome() {
    const outcome = {
      id: crypto.randomUUID(),
      code: `PO${draft.outcomes.length + 1}`,
      text: "",
      indicators: [],
    };
    setDraft({ ...draft, outcomes: [...draft.outcomes, outcome] });
    setSelectedOutcomeId(outcome.id);
  }

  function removeSelectedOutcome() {
    if (!selectedOutcome) return;
    const remaining = draft.outcomes.filter((outcome) => outcome.id !== selectedOutcome.id);
    setDraft({ ...draft, outcomes: remaining });
    setSelectedOutcomeId(remaining[Math.min(selectedOutcomeIndex, remaining.length - 1)]?.id ?? "");
  }

  return (
    <section className="flex flex-col gap-6" aria-label={`${name} syllabus standards`}>
      {showHeading && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">{name}</h3>
            <p className="text-sm text-muted-foreground">
              Pair each program outcome with its program indicators.
            </p>
          </div>
          <Badge variant="outline">
            {canEditOutcomes
              ? `Revision ${standards.revision}`
              : "Program chair maintains these settings"}
          </Badge>
        </div>
      )}
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`chair-${draft.programId}`}>Program chair name</FieldLabel>
            <Input
              id={`chair-${draft.programId}`}
              disabled={!canEditChair || pending}
              value={draft.chair.name}
              onChange={(event) =>
                setDraft({ ...draft, chair: { ...draft.chair, name: event.target.value } })
              }
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`designation-${draft.programId}`}>Designation</FieldLabel>
            <Input
              id={`designation-${draft.programId}`}
              disabled={!canEditChair || pending}
              value={draft.chair.designation}
              onChange={(event) =>
                setDraft({ ...draft, chair: { ...draft.chair, designation: event.target.value } })
              }
            />
          </Field>
        </div>
        <p className="text-sm text-muted-foreground">
          Used to fill Program Chair signature fields for syllabi in this program.
        </p>
      </FieldGroup>
      {canEditChair && !canEditOutcomes && (
        <Button className="self-end" type="button" disabled={pending} onClick={save}>
          {pending ? "Saving…" : "Save program chair"}
        </Button>
      )}
      <Separator />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="font-medium">Program outcome catalog</h4>
          <p className="text-sm text-muted-foreground">
            Select an outcome to edit it and its linked indicators.
          </p>
        </div>
        {canEditOutcomes && (
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={addOutcome}>
            <Plus data-icon="inline-start" />
            Add outcome
          </Button>
        )}
      </div>
      {selectedOutcome ? (
        <div className="grid overflow-hidden rounded-lg border lg:grid-cols-3">
          <div className="border-b bg-muted/30 lg:border-r lg:border-b-0">
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="text-sm font-medium">Outcomes</span>
              <Badge variant="outline">{draft.outcomes.length}</Badge>
            </div>
            <Separator />
            <ScrollArea className="h-56 lg:h-96">
              <div className="flex flex-col gap-1 p-2">
                {draft.outcomes.map((outcome, index) => (
                  <button
                    key={outcome.id}
                    type="button"
                    aria-current={outcome.id === selectedOutcome.id ? "true" : undefined}
                    className={cn(
                      "flex min-w-0 flex-col gap-1 rounded-md px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      outcome.id === selectedOutcome.id && "bg-accent text-accent-foreground",
                    )}
                    onClick={() => setSelectedOutcomeId(outcome.id)}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="font-medium">{outcome.code || `Outcome ${index + 1}`}</span>
                      <span className="text-xs text-muted-foreground">
                        {outcome.indicators.length} PI
                      </span>
                    </span>
                    <span className="line-clamp-2 text-xs text-muted-foreground">
                      {outcome.text || "Untitled outcome"}
                    </span>
                  </button>
                ))}
              </div>
            </ScrollArea>
          </div>
          <div className="p-4 lg:col-span-2">
            <FieldGroup>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">
                    Outcome {selectedOutcomeIndex + 1} of {draft.outcomes.length}
                  </p>
                  <h5 className="font-medium">{selectedOutcome.code || "Untitled outcome"}</h5>
                </div>
                {canEditOutcomes && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={removeSelectedOutcome}
                  >
                    <Trash2 data-icon="inline-start" />
                    Remove outcome
                  </Button>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-6">
                <Field className="sm:col-span-1">
                  <FieldLabel htmlFor={`code-${selectedOutcome.id}`}>Catalog code</FieldLabel>
                  <Input
                    id={`code-${selectedOutcome.id}`}
                    value={selectedOutcome.code}
                    disabled={!canEditOutcomes || pending}
                    onChange={(event) =>
                      updateOutcome(selectedOutcome.id, { code: event.target.value })
                    }
                  />
                </Field>
                <Field className="sm:col-span-5">
                  <FieldLabel htmlFor={`text-${selectedOutcome.id}`}>Outcome</FieldLabel>
                  <Textarea
                    id={`text-${selectedOutcome.id}`}
                    value={selectedOutcome.text}
                    disabled={!canEditOutcomes || pending}
                    onChange={(event) =>
                      updateOutcome(selectedOutcome.id, { text: event.target.value })
                    }
                  />
                </Field>
              </div>
              <FieldDescription>
                Instructors select this outcome; all linked indicators are included automatically.
              </FieldDescription>
              {selectedOutcome.indicators.map((indicator) => (
                <div key={indicator.id} className="grid items-start gap-3 sm:grid-cols-6">
                  <Field className="sm:col-span-1">
                    <FieldLabel htmlFor={`code-${indicator.id}`}>PI code</FieldLabel>
                    <Input
                      id={`code-${indicator.id}`}
                      disabled={!canEditOutcomes || pending}
                      value={indicator.code}
                      onChange={(event) =>
                        updateOutcome(selectedOutcome.id, {
                          indicators: selectedOutcome.indicators.map((item) =>
                            item.id === indicator.id ? { ...item, code: event.target.value } : item,
                          ),
                        })
                      }
                    />
                  </Field>
                  <Field className="sm:col-span-4">
                    <FieldLabel htmlFor={`text-${indicator.id}`}>Program indicator</FieldLabel>
                    <Textarea
                      id={`text-${indicator.id}`}
                      disabled={!canEditOutcomes || pending}
                      value={indicator.text}
                      onChange={(event) =>
                        updateOutcome(selectedOutcome.id, {
                          indicators: selectedOutcome.indicators.map((item) =>
                            item.id === indicator.id ? { ...item, text: event.target.value } : item,
                          ),
                        })
                      }
                    />
                  </Field>
                  {canEditOutcomes && (
                    <Button
                      className="sm:mt-6"
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${indicator.code}`}
                      disabled={pending}
                      onClick={() =>
                        updateOutcome(selectedOutcome.id, {
                          indicators: selectedOutcome.indicators.filter(
                            (item) => item.id !== indicator.id,
                          ),
                        })
                      }
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              ))}
              {canEditOutcomes && (
                <Button
                  className="self-start"
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    updateOutcome(selectedOutcome.id, {
                      indicators: [
                        ...selectedOutcome.indicators,
                        {
                          id: crypto.randomUUID(),
                          code: `PI${selectedOutcomeIndex + 1}.${selectedOutcome.indicators.length + 1}`,
                          text: "",
                        },
                      ],
                    })
                  }
                >
                  <Plus data-icon="inline-start" />
                  Add linked indicator
                </Button>
              )}
            </FieldGroup>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
          <div>
            <p className="font-medium">No outcomes configured</p>
            <p className="text-sm text-muted-foreground">
              Add the approved catalog before instructors use the shared template.
            </p>
          </div>
          {canEditOutcomes && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={addOutcome}
            >
              <Plus data-icon="inline-start" />
              Add first outcome
            </Button>
          )}
        </div>
      )}
      {canEditOutcomes && (
        <div className="flex justify-end">
          <Button disabled={pending} onClick={save}>
            {pending ? "Saving…" : "Save program standards"}
          </Button>
        </div>
      )}
    </section>
  );
}
