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
  const [pending, startTransition] = useTransition();
  const router = useRouter();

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
      toast.success(canEditOutcomes
        ? `Saved ${name} standards. Editable drafts use these values.`
        : `Saved ${name} program chair signatory.`);
      router.refresh();
    });
  }

  return (
    <section className="flex flex-col gap-6" aria-label={`${name} syllabus standards`}>
      {showHeading && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">{name}</h3>
            <p className="text-sm text-muted-foreground">
              Pair each program outcome with its performance indicators.
            </p>
          </div>
          <Badge variant="outline">
            {canEditOutcomes ? `Revision ${standards.revision}` : "Program chair maintains these settings"}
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
      {draft.outcomes.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No outcomes configured. Add the approved catalog before instructors use the shared
          template.
        </p>
      )}
      <div className="flex flex-col gap-6">
        {draft.outcomes.map((outcome, index) => (
          <FieldGroup key={outcome.id}>
            <div className="flex items-center justify-between gap-3">
              <h4 className="font-medium">Outcome {index + 1}</h4>
              {canEditOutcomes && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      outcomes: draft.outcomes.filter((item) => item.id !== outcome.id),
                    })
                  }
                >
                  <Trash2 data-icon="inline-start" />
                  Remove outcome
                </Button>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-6">
              <Field className="sm:col-span-1">
                <FieldLabel htmlFor={`code-${outcome.id}`}>Catalog code</FieldLabel>
                <Input
                  id={`code-${outcome.id}`}
                  value={outcome.code}
                  disabled={!canEditOutcomes || pending}
                  onChange={(event) => updateOutcome(outcome.id, { code: event.target.value })}
                />
              </Field>
              <Field className="sm:col-span-5">
                <FieldLabel htmlFor={`text-${outcome.id}`}>Outcome</FieldLabel>
                <Textarea
                  id={`text-${outcome.id}`}
                  value={outcome.text}
                  disabled={!canEditOutcomes || pending}
                  onChange={(event) => updateOutcome(outcome.id, { text: event.target.value })}
                />
              </Field>
            </div>
            <FieldDescription>
              Instructors select this outcome; all linked indicators are included automatically.
            </FieldDescription>
            {outcome.indicators.map((indicator) => (
              <div key={indicator.id} className="grid items-start gap-3 sm:grid-cols-6">
                <Field className="sm:col-span-1">
                  <FieldLabel htmlFor={`code-${indicator.id}`}>PI code</FieldLabel>
                  <Input
                    id={`code-${indicator.id}`}
                    disabled={!canEditOutcomes || pending}
                    value={indicator.code}
                    onChange={(event) =>
                      updateOutcome(outcome.id, {
                        indicators: outcome.indicators.map((item) =>
                          item.id === indicator.id ? { ...item, code: event.target.value } : item,
                        ),
                      })
                    }
                  />
                </Field>
                <Field className="sm:col-span-4">
                  <FieldLabel htmlFor={`text-${indicator.id}`}>Performance indicator</FieldLabel>
                  <Textarea
                    id={`text-${indicator.id}`}
                    disabled={!canEditOutcomes || pending}
                    value={indicator.text}
                    onChange={(event) =>
                      updateOutcome(outcome.id, {
                        indicators: outcome.indicators.map((item) =>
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
                      updateOutcome(outcome.id, {
                        indicators: outcome.indicators.filter((item) => item.id !== indicator.id),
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
                  updateOutcome(outcome.id, {
                    indicators: [
                      ...outcome.indicators,
                      {
                        id: crypto.randomUUID(),
                        code: `PI${index + 1}.${outcome.indicators.length + 1}`,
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
            <Separator />
          </FieldGroup>
        ))}
      </div>
      {canEditOutcomes && (
        <div className="flex flex-wrap justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() =>
              setDraft({
                ...draft,
                outcomes: [
                  ...draft.outcomes,
                  {
                    id: crypto.randomUUID(),
                    code: `PO${draft.outcomes.length + 1}`,
                    text: "",
                    indicators: [],
                  },
                ],
              })
            }
          >
            <Plus data-icon="inline-start" />
            Add program outcome
          </Button>
          <Button disabled={pending} onClick={save}>
            {pending ? "Saving…" : "Save program standards"}
          </Button>
        </div>
      )}
    </section>
  );
}
