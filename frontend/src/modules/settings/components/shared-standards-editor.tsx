"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { saveSharedStandards } from "../actions/save-standards.action";
import type { Settings } from "../types/settings";

export function SharedStandardsEditor({
  settings,
  templates,
}: {
  settings: Settings;
  templates: { id: string; name: string; status: string }[];
}) {
  const [templateId, setTemplateId] = useState(settings.defaultTemplateId ?? "none");
  const [dean, setDean] = useState(
    settings.sharedSignatories?.dean ?? { name: "", designation: "Dean" },
  );
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <section className="flex flex-col gap-5">
      <div>
        <h3 className="text-lg font-semibold">Shared template and signatories</h3>
        <p className="text-sm text-muted-foreground">
          One layout for CCS. Program settings and course hours supply its managed fields.
        </p>
      </div>
      <FieldGroup>
        <Field>
          <FieldLabel>Published CCS template</FieldLabel>
          <Select value={templateId} onValueChange={setTemplateId} disabled={pending}>
            <SelectTrigger aria-label="Published CCS template">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="none">Use existing template selection</SelectItem>
                {templates
                  .filter(
                    (template) =>
                      template.status === "active" || template.id === settings.defaultTemplateId,
                  )
                  .map((template) => (
                    <SelectItem key={template.id} value={template.id}>
                      {template.name}
                    </SelectItem>
                  ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <FieldDescription>
            The Lists tab uses choice fields from this saved template. Select only after program
            catalogs and both grading targets have passed review.
          </FieldDescription>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="shared-dean-name">Dean name</FieldLabel>
            <Input
              id="shared-dean-name"
              value={dean.name}
              disabled={pending}
              onChange={(event) => setDean({ ...dean, name: event.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="shared-dean-designation">Dean designation</FieldLabel>
            <Input
              id="shared-dean-designation"
              value={dean.designation}
              disabled={pending}
              onChange={(event) => setDean({ ...dean, designation: event.target.value })}
            />
          </Field>
        </div>
      </FieldGroup>
      <Button
        className="self-end"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await saveSharedStandards({
              defaultTemplateId: templateId === "none" ? null : templateId,
              sharedSignatories: { dean },
              standardsRevision: settings.standardsRevision ?? 0,
            });
            if (!result.ok) {
              toast.error(result.error);
              return;
            }
            toast.success("Shared syllabus settings saved.");
            router.refresh();
          })
        }
      >
        {pending ? "Saving…" : "Save shared settings"}
      </Button>
    </section>
  );
}
