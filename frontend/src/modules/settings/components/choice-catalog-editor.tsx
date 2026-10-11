"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/shared/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Badge } from "@/shared/components/ui/badge";
import { Switch } from "@/shared/components/ui/switch";
import { saveChoiceCatalog } from "../actions/save-standards.action";
import type { ChoiceCatalog } from "../types/standards";

function createListKey(label: string) {
  return label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^[^a-z]+/, "list_")
    .slice(0, 100);
}

export function ChoiceCatalogEditor({
  catalog,
  programId,
  canEdit = true,
  scopes,
  sharedCatalogs = [],
  existingCatalogKeys = [],
  showHeading = true,
}: {
  catalog?: ChoiceCatalog;
  programId: string | null;
  canEdit?: boolean;
  scopes?: { programId: string | null; label: string }[];
  sharedCatalogs?: ChoiceCatalog[];
  existingCatalogKeys?: { scopeKey: string; key: string }[];
  showHeading?: boolean;
}) {
  const [draft, setDraft] = useState<ChoiceCatalog>(
    () =>
      catalog ?? {
        id: "",
        key: "",
        scopeKey: programId ? `program:${programId}` : "shared",
        programId,
        label: "",
        selectionMode: "multiple",
        options: [],
        revision: 0,
      },
  );
  const [pending, startTransition] = useTransition();
  const [sharedOverrideKey, setSharedOverrideKey] = useState("");
  const router = useRouter();
  const immutable = catalog?.key === "sdg";
  const disabled = !canEdit || pending || immutable;
  const duplicateForOwner = !catalog && existingCatalogKeys.some(
    (existing) => existing.scopeKey === draft.scopeKey && existing.key === draft.key,
  );
  const hasValidOptions = draft.options.length > 0 &&
    draft.options.every((option) => option.label.trim().length > 0) &&
    (Boolean(catalog) || draft.options.some((option) => !option.archived));

  return (
    <section className="flex flex-col gap-5" aria-label={catalog?.label ?? "New selection list"}>
      {showHeading && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">{catalog?.label ?? "New selection list"}</h3>
          {immutable && <Badge variant="outline">Official SDG catalog</Badge>}
        </div>
      )}
      <FieldGroup>
        {!catalog && scopes && (
          <Field>
            <FieldLabel>List owner</FieldLabel>
            <Select
              value={draft.programId ?? "shared"}
              disabled={disabled}
              onValueChange={(scope) => {
                setSharedOverrideKey("");
                setDraft((current) => {
                    const programId = scope === "shared" ? null : scope;
                    const scopeKey = programId ? `program:${programId}` : "shared";
                    return {
                      ...current,
                      programId,
                      scopeKey,
                      key: createListKey(current.label),
                    };
                });
              }}
            >
              <SelectTrigger aria-label="List owner">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {scopes.map((scope) => (
                    <SelectItem
                      key={scope.programId ?? "shared"}
                      value={scope.programId ?? "shared"}
                    >
                      {scope.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        )}
        {!catalog && draft.programId && sharedCatalogs.some((item) => !item.archived) && (
          <Field>
            <FieldLabel>Shared list to override</FieldLabel>
            <Select
              value={sharedOverrideKey || "new"}
              disabled={disabled}
              onValueChange={(key) => {
                setSharedOverrideKey(key === "new" ? "" : key);
                const sharedList = sharedCatalogs.find((item) => item.key === key);
                setDraft((current) => ({
                  ...current,
                  key: sharedList?.key ?? createListKey(current.label),
                  label: sharedList?.label ?? current.label,
                }));
              }}
            >
              <SelectTrigger aria-label="Shared list to override">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="new">Create a new program list</SelectItem>
                  {sharedCatalogs.filter((item) => !item.archived).map((item) => (
                    <SelectItem key={item.key} value={item.key}>{item.label}</SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldDescription>
              An override keeps the template mapping and changes the available options for this program.
            </FieldDescription>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`label-${catalog?.id ?? "new"}`}>List name</FieldLabel>
            <Input
              id={`label-${catalog?.id ?? "new"}`}
              value={draft.label}
              disabled={disabled}
              onChange={(event) => {
                const label = event.target.value;
                setDraft((current) => ({
                  ...current,
                  label,
                  ...(!catalog && !sharedOverrideKey ? { key: createListKey(label) } : {}),
                }));
              }}
            />
            {!catalog && <FieldDescription>Connect this list to a template field in Template Configuration.</FieldDescription>}
          </Field>
          {!catalog && duplicateForOwner && (
            <Field className="sm:col-span-2">
              <FieldDescription>
                A list with this name already exists for this owner. Choose a different name or edit that list.
              </FieldDescription>
            </Field>
          )}
        </div>
        <Field>
          <FieldLabel>Selection mode</FieldLabel>
          <Select
            value={draft.selectionMode}
            disabled={disabled}
            onValueChange={(value) =>
              setDraft({ ...draft, selectionMode: value as "single" | "multiple" })
            }
          >
            <SelectTrigger aria-label="Selection mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="single">One choice</SelectItem>
                <SelectItem value="multiple">Multiple choices</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <FieldDescription>
          Program lists can override shared options. Archived options remain in historical documents.
        </FieldDescription>
        <div>
          <p className="text-sm font-medium">List options</p>
          <p className="text-sm text-muted-foreground">
            Instructors can choose these values while creating a syllabus.
          </p>
        </div>
        {catalog && !immutable && (
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor={`archive-${catalog.id}`}>Archive this list</FieldLabel>
              <FieldDescription>
                Archived lists are unavailable for new syllabi; existing syllabi keep their saved
                values.
              </FieldDescription>
            </FieldContent>
            <Switch
              id={`archive-${catalog.id}`}
              checked={!!draft.archived}
              disabled={disabled}
              onCheckedChange={(archived) => setDraft({ ...draft, archived })}
            />
          </Field>
        )}
        {draft.options.map((option) => (
          <Field key={option.id} orientation="horizontal">
            <Input
              aria-label="Option label"
              disabled={disabled}
              value={option.label}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  options: draft.options.map((item) =>
                    item.id === option.id ? { ...item, label: event.target.value } : item,
                  ),
                })
              }
            />
            {!immutable && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() =>
                  setDraft({
                    ...draft,
                    options: draft.options.map((item) =>
                      item.id === option.id ? { ...item, archived: !item.archived } : item,
                    ),
                  })
                }
              >
                {option.archived ? "Restore" : "Archive"}
              </Button>
            )}
            {option.archived && <Badge variant="outline">Archived</Badge>}
          </Field>
        ))}
        {!immutable && canEdit && (
          <Button
            className="self-start"
            type="button"
            variant="outline"
            size="sm"
            disabled={pending || (!catalog && (!draft.key || duplicateForOwner))}
            onClick={() =>
              setDraft({
                ...draft,
                options: [...draft.options, { id: crypto.randomUUID(), label: "" }],
              })
            }
          >
            <Plus data-icon="inline-start" />
            Add option
          </Button>
        )}
      </FieldGroup>
      {!immutable && canEdit && (
        <Button
          className="self-end"
          disabled={pending || !draft.key.trim() || !draft.label.trim() || !hasValidOptions || duplicateForOwner}
          onClick={() =>
            startTransition(async () => {
              const result = await saveChoiceCatalog(draft, !catalog);
              if (!result.ok) {
                toast.error(result.error);
                return;
              }
              toast.success("Selection list saved.");
              router.refresh();
            })
          }
        >
          {pending ? "Saving…" : catalog ? "Save selection list" : "Create selection list"}
        </Button>
      )}
    </section>
  );
}
