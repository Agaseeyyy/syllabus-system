"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { PlusIcon, RotateCcwIcon, Trash2Icon, UploadIcon } from "lucide-react";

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
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Separator } from "@/shared/components/ui/separator";
import { Switch } from "@/shared/components/ui/switch";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  addAnnotationUrl,
  saveAnnotationSettings,
  uploadAnnotationPdf,
} from "@/modules/settings/actions/annotation-settings.action";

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
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sourceErrors, setSourceErrors] = useState<Record<string, string>>({});
  const [pendingRemove, setPendingRemove] = useState<number | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const dirty = JSON.stringify(dimensions) !== JSON.stringify(saved);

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

  return (
    <Card aria-labelledby="content-highlights-heading">
      <CardHeader>
        {/* role=heading keeps the card title in the document outline without
            restyling the shadcn Card primitive. */}
        <CardTitle role="heading" aria-level={2} id="content-highlights-heading">
          Content highlights
        </CardTitle>
        <CardDescription>
          Dimensions the AI may mark in {programName} syllabi, with the guidance and source material it grounds on.
          Up to {ANNOTATION_MAX_DIMENSIONS} dimensions, {ANNOTATION_MAX_SOURCES} sources each
          ({ANNOTATION_SOURCE_MAX_PAGES} pages / 20 MB per PDF). Only SDG, GAD and AI export as Word highlights.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4">
          {overflow ? (
            <p role="status" className="text-xs font-medium">
              This program has more than {ANNOTATION_MAX_DIMENSIONS} stored dimensions. Only {ANNOTATION_MAX_DIMENSIONS} are
              shown ({droppedCount} not loaded, customs after the cap). Remove unused dimensions and save to clean it up.
            </p>
          ) : null}
          {errors.summary ? (
            <p role="alert" className="text-xs font-medium text-destructive">{errors.summary}</p>
          ) : null}

          {dimensions.map((dimension, index) => {
            const enabled = dimension.enabled;
            const atSourceCap = dimension.sources.length >= ANNOTATION_MAX_SOURCES;
            return (
              <div key={dimension.key} className="flex flex-col gap-3 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Badge variant="outline" mono title="Stored key, fixed after the first save">{dimension.key}</Badge>
                    {dimension.builtin ? <Badge variant="secondary">Built-in</Badge> : null}
                  </div>
                  {/* Each label travels with its switch, so a narrow header wraps
                      whole pairs and never splits "Required" from its control. */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="flex items-center gap-2">
                      <Label htmlFor={`enabled-${dimension.key}`}>Enabled</Label>
                      <Switch
                        id={`enabled-${dimension.key}`}
                        checked={enabled}
                        onCheckedChange={checked => patch(index, { enabled: checked === true })}
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Label htmlFor={`auto-${dimension.key}`}>Auto</Label>
                      <Switch
                        id={`auto-${dimension.key}`}
                        checked={dimension.auto}
                        onCheckedChange={checked => patch(index, { auto: checked === true })}
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Label htmlFor={`required-${dimension.key}`}>Required</Label>
                      <Switch
                        id={`required-${dimension.key}`}
                        checked={dimension.required}
                        onCheckedChange={checked => patch(index, { required: checked === true })}
                      />
                    </div>
                    {!dimension.builtin ? (
                      <div className="ml-auto flex items-center">
                        <Button
                          type="button"
                          variant="quiet"
                          size="icon-sm"
                          aria-label="Remove dimension"
                          onClick={() => (dimension.sources.length > 0 ? setPendingRemove(index) : removeDimension(index))}
                        >
                          <Trash2Icon aria-hidden />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* The switches above stay live; the body dims so an off
                    dimension never looks active. */}
                <div className="flex flex-col gap-3">
                  {!enabled ? (
                    <p className="text-xs text-muted-foreground">
                      This dimension is off — it is not marked by the AI and not highlighted on export.
                    </p>
                  ) : null}

                  <div className="flex flex-col gap-3 data-[state=off]:opacity-60" data-state={enabled ? "on" : "off"}>
                    <div className="grid gap-2 lg:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <Label htmlFor={`label-${dimension.key}`}>Label</Label>
                        <Input
                          id={`label-${dimension.key}`}
                          value={dimension.label}
                          maxLength={24}
                          aria-invalid={showError(`label:${dimension.key}`) ? true : undefined}
                          aria-describedby={showError(`label:${dimension.key}`) ? `label-error-${dimension.key}` : undefined}
                          onChange={event => patchLabel(index, event.target.value)}
                          onBlur={() => setTouched(current => ({ ...current, [`label:${dimension.key}`]: true }))}
                        />
                        {showError(`label:${dimension.key}`) ? (
                          <p id={`label-error-${dimension.key}`} role="alert" className="text-xs text-destructive">
                            {errors[`label:${dimension.key}`]}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor={`name-${dimension.key}`}>Full name</Label>
                        <Input
                          id={`name-${dimension.key}`}
                          value={dimension.name}
                          maxLength={80}
                          aria-invalid={showError(`name:${dimension.key}`) ? true : undefined}
                          aria-describedby={showError(`name:${dimension.key}`) ? `name-error-${dimension.key}` : undefined}
                          onChange={event => patch(index, { name: event.target.value })}
                          onBlur={() => setTouched(current => ({ ...current, [`name:${dimension.key}`]: true }))}
                        />
                        {showError(`name:${dimension.key}`) ? (
                          <p id={`name-error-${dimension.key}`} role="alert" className="text-xs text-destructive">
                            {errors[`name:${dimension.key}`]}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`guidance-${dimension.key}`}>Guidance for the AI</Label>
                      <Textarea
                        id={`guidance-${dimension.key}`}
                        value={dimension.guidance}
                        rows={2}
                        maxLength={2000}
                        placeholder="What counts as a highlight for this dimension?"
                        onChange={event => patch(index, { guidance: event.target.value })}
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium text-foreground">Sources</p>
                        <p className="text-xs text-muted-foreground">
                          {dimension.sources.length}/{ANNOTATION_MAX_SOURCES} sources
                        </p>
                      </div>
                      {dimension.sources.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No sources yet.</p>
                      ) : (
                        <ul className="flex flex-col gap-1">
                          {dimension.sources.map((source, sourceIndex) => (
                            <li key={`${source.url ?? source.filename}-${sourceIndex}`} className="flex min-w-0 items-center gap-2 text-xs">
                              <Badge variant={source.state === "ready" ? "secondary" : "outline"}>
                                {SOURCE_STATE_LABEL[source.state ?? "ready"] ?? "Ready"}
                              </Badge>
                              <span className="min-w-0 truncate text-muted-foreground">
                                {source.filename ?? source.url ?? "Source"}
                              </span>
                              {source.fetchedAt ? (
                                <span className="shrink-0 text-muted-foreground">{source.fetchedAt.slice(0, 10)}</span>
                              ) : null}
                              <Button
                                type="button"
                                variant="quiet"
                                size="icon-xs"
                                aria-label="Remove source"
                                onClick={() => removeSource(index, sourceIndex)}
                              >
                                <Trash2Icon className="size-3" aria-hidden />
                              </Button>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="flex flex-col gap-1">
                        <Label htmlFor={`source-url-${dimension.key}`}>Source URL</Label>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <Input
                            id={`source-url-${dimension.key}`}
                            type="url"
                            placeholder="https://…"
                            value={urlDrafts[dimension.key] ?? ""}
                            onChange={event => setUrlDrafts(current => ({ ...current, [dimension.key]: event.target.value }))}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={atSourceCap}
                            onClick={() => void addUrl(index)}
                          >
                            Add URL
                          </Button>
                          <input
                            ref={element => { fileInputs.current[dimension.key] = element; }}
                            type="file"
                            accept="application/pdf,.pdf"
                            className="sr-only"
                            tabIndex={-1}
                            aria-hidden
                            onChange={event => void addPdf(index, event.target.files?.[0])}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={atSourceCap}
                            onClick={() => fileInputs.current[dimension.key]?.click()}
                          >
                            <UploadIcon data-icon="inline-start" />
                            Upload PDF
                          </Button>
                        </div>
                      </div>
                      {sourceErrors[dimension.key] ? (
                        <p role="alert" className="text-xs text-destructive">{sourceErrors[dimension.key]}</p>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          <Separator />

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={dimensions.length >= ANNOTATION_MAX_DIMENSIONS}
                title={dimensions.length >= ANNOTATION_MAX_DIMENSIONS
                  ? `At most ${ANNOTATION_MAX_DIMENSIONS} dimensions, including the three built-ins.`
                  : undefined}
                onClick={addDimension}
              >
                <PlusIcon data-icon="inline-start" />
                Add dimension
              </Button>
              <Button type="button" variant="quiet" size="sm" onClick={() => setResetOpen(true)}>
                <RotateCcwIcon data-icon="inline-start" />
                Reset to defaults
              </Button>
              <span className="text-xs text-muted-foreground">
                {dimensions.length} of {ANNOTATION_MAX_DIMENSIONS} dimensions
              </span>
            </div>

            {saveError ? (
              <p role="alert" className="text-xs font-medium text-destructive">{saveError}</p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              {dirty ? <span className="text-xs text-muted-foreground">Unsaved changes</span> : null}
              <div className="ml-auto flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!dirty || isSaving}
                  onClick={() => { setDimensions(saved); setSaveError(null); }}
                >
                  Discard
                </Button>
                <Button type="button" size="sm" disabled={!dirty || isSaving} onClick={() => void save()}>
                  {isSaving ? "Saving…" : "Save highlights"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </CardContent>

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
              onClick={() => { if (pendingRemove !== null) removeDimension(pendingRemove); setPendingRemove(null); }}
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
              }}
            >
              Reset
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
