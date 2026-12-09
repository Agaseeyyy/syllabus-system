"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  LinkIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";

import {
  ANNOTATION_MAX_DIMENSIONS,
  ANNOTATION_MAX_SOURCES,
  ANNOTATION_SOURCE_MAX_BYTES,
  ANNOTATION_SOURCE_MAX_PAGES,
  type AnnotationDimensionConfig,
  type AnnotationSource,
  defaultAnnotationDimensions,
} from "@syllabus-system/shared";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import {
  Field,
  FieldError,
  FieldLabel,
} from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Separator } from "@/shared/components/ui/separator";
import { Switch } from "@/shared/components/ui/switch";
import { Textarea } from "@/shared/components/ui/textarea";
import { cn } from "@/shared/utils/utils";
import {
  addAnnotationUrl,
  saveAnnotationSettings,
  uploadAnnotationPdf,
} from "@/modules/settings/actions/annotation-settings.action";
import { SettingsSection } from "@/modules/settings/components/settings-section";

type AnnotationDimensionsEditorProps = {
  programId: string;
  programName: string;
  initialDimensions: AnnotationDimensionConfig[];
  overflow?: boolean;
  droppedCount?: number;
};

const SOURCE_STATE_LABEL: Record<string, string> = {
  ready: "Ready",
  pending: "Pending",
  failed: "Failed",
};

const SOURCE_STATE_VARIANT: Record<string, "success" | "warning" | "destructive"> = {
  ready: "success",
  pending: "warning",
  failed: "destructive",
};

const SAVE_FAILED = "Could not reach the server. Your changes are still here — try saving again.";

function slugFromLabel(label: string, taken: string[]): string {
  const base = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 28) || "custom";
  let key = base;
  let index = 2;
  while (taken.includes(key)) {
    key = `${base}_${index}`;
    index += 1;
  }
  return key;
}

export function AnnotationDimensionsEditor({
  programId,
  programName,
  initialDimensions,
  overflow = false,
  droppedCount = 0,
}: AnnotationDimensionsEditorProps) {
  const [dimensions, setDimensions] = useState<AnnotationDimensionConfig[]>(initialDimensions);
  const [saved, setSaved] = useState<AnnotationDimensionConfig[]>(initialDimensions);
  const [isSaving, setIsSaving] = useState(false);
  const [urlDrafts, setUrlDrafts] = useState<Record<string, string>>({});
  const [urlFormFor, setUrlFormFor] = useState<string | null>(null);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sourceErrors, setSourceErrors] = useState<Record<string, string>>({});
  const [pendingRemove, setPendingRemove] = useState<number | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [mobileDetail, setMobileDetail] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const dirty = JSON.stringify(dimensions) !== JSON.stringify(saved);
  const savedByKey = new Map(saved.map(dimension => [dimension.key, JSON.stringify(dimension)]));

  const errors: Record<string, string> = {};
  for (const dimension of dimensions) {
    if (!dimension.label.trim()) errors[`label:${dimension.key}`] = "Enter a label.";
    if (!dimension.name.trim()) errors[`name:${dimension.key}`] = "Enter a full name.";
  }
  if (!dimensions.some(dimension => dimension.enabled)) {
    errors.summary = "Keep at least one dimension enabled.";
  }
  const blockingError = errors.summary ?? Object.values(errors)[0] ?? null;
  const showError = (path: string) => (touched[path] || submitAttempted ? errors[path] : undefined);

  const selectedIndex = dimensions.findIndex(dimension => dimension.key === selectedKey);
  const activeIndex = selectedIndex >= 0 ? selectedIndex : 0;
  const active = dimensions[activeIndex];

  const savedKeys = new Set(saved.map(dimension => dimension.key));
  const addedCount = dimensions.filter(dimension => !savedKeys.has(dimension.key)).length;
  const removedCount = saved.filter(
    dimension => !dimensions.some(item => item.key === dimension.key),
  ).length;
  const editedCount = dimensions.filter(
    dimension =>
      savedKeys.has(dimension.key) &&
      savedByKey.get(dimension.key) !== JSON.stringify(dimension),
  ).length;
  const dirtySummary = [
    editedCount ? `${editedCount} edited` : "",
    addedCount ? `${addedCount} added` : "",
    removedCount ? `${removedCount} removed` : "",
  ].filter(Boolean).join(" · ") || "Waiting to save";

  const patch = (index: number, changes: Partial<AnnotationDimensionConfig>) => {
    setDimensions(current => current.map((item, position) => (position === index ? { ...item, ...changes } : item)));
    setSaveError(null);
  };

  /**
   * A custom key is derived from the label until the dimension is saved for the
   * first time; after that the stored key is frozen (keys are immutable) and the
   * badge shows exactly what the server holds.
   */
  const patchLabel = (index: number, label: string) => {
    setDimensions(current => current.map((item, position) => {
      if (position !== index) return item;
      const persisted = saved.some(entry => entry.key === item.key);
      if (item.builtin || persisted) return { ...item, label };
      const taken = current.filter((_, other) => other !== index).map(entry => entry.key);
      return { ...item, label, key: slugFromLabel(label || "Custom", taken) };
    }));
    setSaveError(null);
  };

  const removeDimension = (index: number) => {
    const dimension = dimensions[index];
    if (!dimension || dimension.builtin) return;
    setDimensions(current => current.filter((_, position) => position !== index));
    setSelectedKey("");
    setSaveError(null);
  };

  const addSource = (index: number, source: AnnotationSource) => {
    setDimensions(current => current.map((item, position) => {
      if (position !== index) return item;
      if (item.sources.length >= ANNOTATION_MAX_SOURCES) return item;
      return { ...item, sources: [...item.sources, source] };
    }));
  };

  const removeSource = (index: number, sourceIndex: number) => {
    setDimensions(current => current.map((item, position) =>
      position === index ? { ...item, sources: item.sources.filter((_, i) => i !== sourceIndex) } : item));
  };

  const addDimension = () => {
    if (dimensions.length >= ANNOTATION_MAX_DIMENSIONS) return;
    const key = slugFromLabel("Custom", dimensions.map(item => item.key));
    setDimensions(current => [...current, {
      key, label: "Custom", name: "Custom highlight", guidance: "", sources: [],
      required: false, auto: true, enabled: true, builtin: false,
    }]);
    setSelectedKey(key);
    setMobileDetail(true);
    setSaveError(null);
  };

  const setSourceError = (key: string, message: string | null) => {
    setSourceErrors(current => {
      const next = { ...current };
      if (message) next[key] = message;
      else delete next[key];
      return next;
    });
  };

  const save = async () => {
    setSubmitAttempted(true);
    setSaveError(null);
    if (blockingError) {
      setSaveError(blockingError);
      toast.error(blockingError);
      // Move the editor to the first dimension that blocks, so the message and
      // the offending field are on screen together.
      const blockedKey = Object.keys(errors)
        .filter(path => path !== "summary")
        .map(path => path.split(":")[1])
        .find(key => key && dimensions.some(dimension => dimension.key === key));
      if (blockedKey) {
        setSelectedKey(blockedKey);
        setMobileDetail(true);
      }
      return;
    }
    setIsSaving(true);
    try {
      const result = await saveAnnotationSettings(programId, dimensions);
      if (!result.ok) {
        // A field error or a refused save keeps the dirty state and states the
        // reason next to the action, so the chair never believes it applied.
        const message = result.fieldErrors?.[0]?.message ?? result.error;
        setSaveError(message);
        toast.error(message);
        return;
      }
      setDimensions(result.data.dimensions);
      setSaved(result.data.dimensions);
      toast.success("Highlight settings saved.");
    } catch {
      // Inline is the source of truth; the toast repeats the same sentence.
      setSaveError(SAVE_FAILED);
      toast.error(SAVE_FAILED);
    } finally {
      setIsSaving(false);
    }
  };

  const addUrl = async (index: number) => {
    const dimension = dimensions[index];
    const url = (urlDrafts[dimension.key] ?? "").trim();
    if (!url) return;
    setSourceError(dimension.key, null);
    try {
      const result = await addAnnotationUrl(programId, url);
      if (!result.ok) {
        setSourceError(dimension.key, result.error);
        toast.error(result.error);
        return;
      }
      addSource(index, result.data);
      setUrlDrafts(current => ({ ...current, [dimension.key]: "" }));
      setUrlFormFor(null);
      toast[result.data.state === "pending" ? "warning" : "success"](
        result.data.state === "pending" ? result.data.message ?? "Saved as pending." : "Source added.",
      );
    } catch {
      setSourceError(dimension.key, "Could not reach the server to add that URL.");
      toast.error("Could not add that URL.");
    }
  };

  const addPdf = async (index: number, file: File | undefined) => {
    const dimension = dimensions[index];
    if (!file) return;
    if (file.size > ANNOTATION_SOURCE_MAX_BYTES) {
      setSourceError(dimension.key, "That PDF is larger than 20 MB.");
      toast.error("That PDF is larger than 20 MB.");
      return;
    }
    setSourceError(dimension.key, null);
    const form = new FormData();
    form.append("file", file);
    try {
      const result = await uploadAnnotationPdf(programId, form);
      if (!result.ok) {
        setSourceError(dimension.key, result.error);
        toast.error(result.error);
        return;
      }
      addSource(index, result.data);
      toast.success("PDF source added.");
    } catch {
      setSourceError(dimension.key, "Could not reach the server to upload that PDF.");
      toast.error("Could not upload that PDF.");
    }
  };

  const customLabels = dimensions.filter(dimension => !dimension.builtin).map(dimension => dimension.label);
  const atDimensionCap = dimensions.length >= ANNOTATION_MAX_DIMENSIONS;

  return (
    <SettingsSection
      id="content-highlights-heading"
      title="Content highlights"
      description={`Dimensions the AI may mark in ${programName} syllabi, with the guidance and sources it grounds on.`}
      footer={
        dirty ? (
          <>
            {/* Phones pin the bar to the viewport (the shell's main is an
                overflow container, so `sticky` cannot); the spacer keeps the
                last source row clear of it. */}
            <div aria-hidden className="h-24 lg:hidden" />
            <div
              role="region"
              aria-label="Unsaved changes"
              data-slot="card-footer"
              className="fixed inset-x-0 bottom-0 z-20 flex flex-col gap-2 border-t border-border bg-card px-4 py-3 lg:static lg:rounded-b-xl lg:bg-muted/50"
            >
            {saveError && saveError !== errors.summary ? (
              <p role="alert" className="text-xs font-medium text-destructive">{saveError}</p>
            ) : null}
            {errors.summary ? (
              <p role="alert" className="text-xs font-medium text-destructive">{errors.summary}</p>
            ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="text-sm font-medium">Unsaved changes</p>
                  <p className="text-xs text-muted-foreground">{dirtySummary}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSaving}
                    onClick={() => { setDimensions(saved); setSaveError(null); }}
                  >
                    Discard
                  </Button>
                  <Button type="button" size="sm" disabled={isSaving} onClick={() => void save()}>
                    {isSaving ? "Saving…" : "Save highlights"}
                  </Button>
                </div>
              </div>
            </div>
          </>
        ) : null
      }
    >
      {overflow ? (
        <p role="status" className="text-xs font-medium">
          This program has more than {ANNOTATION_MAX_DIMENSIONS} stored dimensions. Only {ANNOTATION_MAX_DIMENSIONS} are
          shown ({droppedCount} not loaded, customs after the cap). Remove unused dimensions and save to clean it up.
        </p>
      ) : null}

      <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
        <div className={cn("flex min-w-0 flex-col gap-3 lg:w-56 lg:shrink-0", mobileDetail && "hidden lg:flex")}>
          <ul aria-label="Highlight dimensions" className="flex flex-col gap-0.5">
            {dimensions.map(dimension => {
              const isActive = dimension.key === active?.key;
              const isDirty = savedByKey.get(dimension.key) !== JSON.stringify(dimension);
              const sourceCount = dimension.sources.length;
              return (
                <li key={dimension.key}>
                  <button
                    type="button"
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => { setSelectedKey(dimension.key); setMobileDetail(true); }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors",
                      isActive ? "bg-muted" : "hover:bg-muted/60",
                      !dimension.enabled && "text-muted-foreground",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        dimension.enabled ? "bg-chart-2" : "bg-muted-foreground/40",
                      )}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-mono text-xs text-muted-foreground">
                        {dimension.key} · {sourceCount} {sourceCount === 1 ? "source" : "sources"}
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-medium">
                          {dimension.label.trim() || "Untitled"}
                        </span>
                        {dimension.builtin ? <Badge variant="secondary" size="xs">Built-in</Badge> : null}
                        {isDirty ? (
                          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary" />
                        ) : null}
                      </span>
                    </span>
                    <ChevronRightIcon aria-hidden className="size-4 shrink-0 lg:hidden" />
                    {isDirty ? <span className="sr-only">Unsaved changes</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={atDimensionCap}
              title={atDimensionCap
                ? `At most ${ANNOTATION_MAX_DIMENSIONS} dimensions, including the three built-ins.`
                : undefined}
              onClick={addDimension}
            >
              <PlusIcon data-icon="inline-start" />
              Add dimension
            </Button>
            <Button type="button" variant="quiet" size="sm" onClick={() => setResetOpen(true)}>
              <RotateCcwIcon data-icon="inline-start" />
              Reset
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {dimensions.length} of {ANNOTATION_MAX_DIMENSIONS} dimensions. Only SDG, GAD and AI
            export as Word highlights.
          </p>
        </div>

        <Separator orientation="vertical" className="hidden self-stretch lg:block" />

        {/* overflow-x-clip is explicit: overflow-y alone computes overflow-x to auto and shows a bar. */}
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col gap-4 overflow-x-clip lg:max-h-144 lg:overflow-y-auto",
            !mobileDetail && "hidden lg:flex",
          )}
        >
          {active ? (
            <>
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Button
                      type="button"
                      variant="quiet"
                      size="sm"
                      className="lg:hidden"
                      onClick={() => setMobileDetail(false)}
                    >
                      <ArrowLeftIcon data-icon="inline-start" />
                      All dimensions
                    </Button>
                    <span
                      className="truncate font-mono text-xs text-muted-foreground"
                      title="Stored key. Generated from the label and fixed once the dimension is saved."
                    >
                      {active.key}
                    </span>
                    {active.builtin ? (
                      <Badge variant="secondary" size="xs">Built-in</Badge>
                    ) : (
                      <Badge variant="outline" size="xs">Custom</Badge>
                    )}
                  </div>
                  {!active.builtin ? (
                    <Button
                      type="button"
                      variant="quiet-destructive"
                      size="sm"
                      onClick={() => (active.sources.length > 0 ? setPendingRemove(activeIndex) : removeDimension(activeIndex))}
                    >
                      <Trash2Icon data-icon="inline-start" />
                      Remove
                    </Button>
                  ) : null}
                </div>
                <h3 className="text-base font-medium">{active.label.trim() || "Untitled dimension"}</h3>
              </div>

              <div className="flex min-w-0 flex-col gap-4">
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <Field className="min-w-0" data-invalid={showError(`label:${active.key}`) ? true : undefined}>
                    <FieldLabel htmlFor={`label-${active.key}`}>Label</FieldLabel>
                    <Input
                      id={`label-${active.key}`}
                      value={active.label}
                      maxLength={24}
                      aria-invalid={showError(`label:${active.key}`) ? true : undefined}
                      aria-describedby={showError(`label:${active.key}`) ? `label-error-${active.key}` : undefined}
                      onChange={event => patchLabel(activeIndex, event.target.value)}
                      onBlur={() => setTouched(current => ({ ...current, [`label:${active.key}`]: true }))}
                    />
                    <FieldError id={`label-error-${active.key}`}>
                      {showError(`label:${active.key}`)}
                    </FieldError>
                    <p className="text-xs text-muted-foreground">
                      Short name used on the highlight ribbon.
                    </p>
                  </Field>
                  <Field className="min-w-0" data-invalid={showError(`name:${active.key}`) ? true : undefined}>
                    <FieldLabel htmlFor={`name-${active.key}`}>Full name</FieldLabel>
                    <Input
                      id={`name-${active.key}`}
                      value={active.name}
                      maxLength={80}
                      aria-invalid={showError(`name:${active.key}`) ? true : undefined}
                      aria-describedby={showError(`name:${active.key}`) ? `name-error-${active.key}` : undefined}
                      onChange={event => patch(activeIndex, { name: event.target.value })}
                      onBlur={() => setTouched(current => ({ ...current, [`name:${active.key}`]: true }))}
                    />
                    <FieldError id={`name-error-${active.key}`}>
                      {showError(`name:${active.key}`)}
                    </FieldError>
                    <p className="text-xs text-muted-foreground">
                      Long name used in warnings and tooltips.
                    </p>
                  </Field>
                </div>

                <div className="grid min-w-0 grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                  {[
                    {
                      id: `enabled-${active.key}`,
                      label: "Enabled",
                      checked: active.enabled,
                      hint: "Marked in drafts and highlighted on export.",
                      onChange: (checked: boolean) => patch(activeIndex, { enabled: checked }),
                    },
                    {
                      id: `auto-${active.key}`,
                      label: "Auto",
                      checked: active.auto,
                      hint: "Runs when a draft is annotated automatically.",
                      onChange: (checked: boolean) => patch(activeIndex, { auto: checked }),
                    },
                    {
                      id: `required-${active.key}`,
                      label: "Required",
                      checked: active.required,
                      hint: "Warns when a draft skips it. Never blocks saving or approval.",
                      onChange: (checked: boolean) => patch(activeIndex, { required: checked }),
                    },
                  ].map((behaviour) => (
                    <div
                      key={behaviour.id}
                      className="flex min-w-0 flex-col gap-1.5 py-3 pr-3 first:pt-0 last:pb-0 sm:px-4 sm:py-0 sm:first:pl-0 sm:last:pr-3"
                    >
                      {/* pr-3 and -mr-3 seat the Switch's 12px expanded hit area inside the cell's padding. */}
                      <div className="-mr-3 flex min-w-0 items-center justify-between gap-2 pr-3">
                        <Label htmlFor={behaviour.id} className="min-w-0 break-words">
                          {behaviour.label}
                        </Label>
                        <Switch
                          id={behaviour.id}
                          checked={behaviour.checked}
                          aria-describedby={`${behaviour.id}-hint`}
                          onCheckedChange={checked => behaviour.onChange(checked === true)}
                        />
                      </div>
                      <p
                        id={`${behaviour.id}-hint`}
                        className="min-w-0 break-words text-xs leading-relaxed text-muted-foreground"
                      >
                        {behaviour.hint}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-4 data-[state=off]:opacity-60" data-state={active.enabled ? "on" : "off"}>
                <Field>
                  <FieldLabel htmlFor={`guidance-${active.key}`}>Guidance for the AI</FieldLabel>
                  <Textarea
                    id={`guidance-${active.key}`}
                    value={active.guidance}
                    rows={2}
                    maxLength={2000}
                    placeholder="What counts as a highlight for this dimension?"
                    onChange={event => patch(activeIndex, { guidance: event.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional. Added to the AI instructions for this dimension.
                  </p>
                </Field>

                <div role="group" aria-labelledby={`sources-${active.key}`} className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 id={`sources-${active.key}`} className="text-sm font-medium">Sources</h4>
                    <span className="text-xs text-muted-foreground">
                      {active.sources.length}/{ANNOTATION_MAX_SOURCES} sources
                    </span>
                  </div>

                  {active.sources.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No sources yet. Guidance alone still applies.
                    </p>
                  ) : (
                    <ul className="flex flex-col divide-y divide-border">
                      {active.sources.map((source, sourceIndex) => (
                        <li
                          key={`${source.url ?? source.filename}-${sourceIndex}`}
                          className="flex min-w-0 items-center gap-2 py-1.5"
                        >
                          <Badge variant={SOURCE_STATE_VARIANT[source.state ?? "ready"] ?? "muted"} size="sm">
                            {SOURCE_STATE_LABEL[source.state ?? "ready"] ?? "Ready"}
                          </Badge>
                          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                            {source.filename ?? source.url ?? "Source"}
                          </span>
                          {source.fetchedAt ? (
                            <span className="shrink-0 text-xs text-muted-foreground">{source.fetchedAt.slice(0, 10)}</span>
                          ) : null}
                          <Button
                            type="button"
                            variant="quiet"
                            size="icon-xs"
                            aria-label={`Remove ${source.filename ?? source.url ?? "source"}`}
                            onClick={() => removeSource(activeIndex, sourceIndex)}
                          >
                            <Trash2Icon aria-hidden />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <ButtonGroup>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={active.sources.length >= ANNOTATION_MAX_SOURCES}
                        aria-expanded={urlFormFor === active.key}
                        onClick={() => setUrlFormFor(current => (current === active.key ? null : active.key))}
                      >
                        <LinkIcon data-icon="inline-start" />
                        Add URL
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={active.sources.length >= ANNOTATION_MAX_SOURCES}
                        onClick={() => fileInput.current?.click()}
                      >
                        <UploadIcon data-icon="inline-start" />
                        Add PDF
                      </Button>
                    </ButtonGroup>
                    <p className="text-xs text-muted-foreground">
                      Up to {ANNOTATION_MAX_SOURCES} sources · {ANNOTATION_SOURCE_MAX_PAGES} pages or 20 MB per PDF
                    </p>
                  </div>

                  <input
                    ref={fileInput}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden
                    onChange={event => {
                      void addPdf(activeIndex, event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />

                  {urlFormFor === active.key ? (
                    <form
                      className="flex flex-col gap-2 sm:flex-row sm:items-center"
                      onSubmit={event => {
                        event.preventDefault();
                        void addUrl(activeIndex);
                      }}
                    >
                      <Input
                        type="url"
                        aria-label="Source URL"
                        placeholder="https://…"
                        autoFocus
                        value={urlDrafts[active.key] ?? ""}
                        onChange={event => setUrlDrafts(current => ({ ...current, [active.key]: event.target.value }))}
                      />
                      <div className="flex items-center gap-2">
                        <Button type="submit" variant="outline" size="sm" disabled={active.sources.length >= ANNOTATION_MAX_SOURCES}>
                          Add source
                        </Button>
                        <Button type="button" variant="quiet" size="sm" onClick={() => setUrlFormFor(null)}>
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : null}

                  {sourceErrors[active.key] ? (
                    <p role="alert" className="text-xs text-destructive">{sourceErrors[active.key]}</p>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No dimension is selected.
            </p>
          )}
        </div>
      </div>

      <AlertDialog open={pendingRemove !== null} onOpenChange={open => { if (!open) setPendingRemove(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this dimension?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingRemove !== null
                ? `“${dimensions[pendingRemove]?.label}” and its ${dimensions[pendingRemove]?.sources.length ?? 0} source(s) will be removed when you save. Existing highlights in saved syllabi are not changed.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => { if (pendingRemove !== null) removeDimension(pendingRemove); setPendingRemove(null); setMobileDetail(false); }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset to the default dimensions?</AlertDialogTitle>
            <AlertDialogDescription>
              {customLabels.length > 0
                ? `This removes ${customLabels.length} custom dimension(s) — ${customLabels.join(", ")} — and restores SDG, GAD and AI with their default labels and no guidance. Nothing is saved until you press Save highlights.`
                : "This restores SDG, GAD and AI to their default labels and clears their guidance. Nothing is saved until you press Save highlights."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setDimensions(defaultAnnotationDimensions());
                setSaveError(null);
                setResetOpen(false);
                setSelectedKey("");
                setMobileDetail(false);
              }}
            >
              Reset
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}
