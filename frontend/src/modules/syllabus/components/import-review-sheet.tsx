"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, FileUp, Loader2, Minus, Plus, PlusIcon, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Label } from "@/shared/components/ui/label";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { Spinner } from "@/shared/components/ui/spinner";
import { PdfViewer, type PdfViewerHandle } from "@/shared/components/pdf-viewer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

export type ImportUnmappedItem = { heading: string; excerpt: string };

export type ImportReviewMeta = {
  templateId: string;
  templateName?: string;
  courseId: string;
  curriculumId: string;
  unmapped: ImportUnmappedItem[];
  stats: { fields: number; matched: number; tables: number; rows: number } | null;
  mappingPartial: boolean;
  editableContents: Record<string, unknown>;
};

export function ImportReviewSheet({
  open,
  onOpenChange,
  meta,
  onCommitted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meta: ImportReviewMeta | null;
  onCommitted?: (id: string) => void;
}) {
  const router = useRouter();
  const [contents, setContents] = useState<Record<string, unknown>>({});
  const [isCommitting, setIsCommitting] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [pdfBuffer, setPdfBuffer] = useState<Uint8Array | undefined>();
  const [pdfError, setPdfError] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [pdfState, setPdfState] = useState({ scale: 1 });

  useEffect(() => {
    if (open && meta) {
      setContents(JSON.parse(JSON.stringify(meta.editableContents)) as Record<string, unknown>);
      setPreviewVisible(false);
      setPdfBuffer(undefined);
      setPdfError(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, meta]);

  useEffect(() => {
    if (!previewVisible || !meta || !open) return;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      setPdfLoading(true);
      setPdfError(false);
      try {
        const res = await fetch("/api/v1/syllabus/import/preview-pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ templateId: meta.templateId, contents }),
        });
        if (!res.ok) throw new Error(`PDF preview failed (${res.status})`);
        const blob = await res.blob();
        const buf = new Uint8Array(await blob.arrayBuffer());
        if (!cancelled) setPdfBuffer(buf);
      } catch {
        if (!cancelled) setPdfError(true);
      } finally {
        if (!cancelled) setPdfLoading(false);
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(timeout); };
  }, [meta, previewVisible, open, contents]);

  useEffect(() => {
    const interval = setInterval(() => {
      const h = viewerRef.current;
      if (!h) return;
      setPdfState({ scale: h.getScale() });
    }, 300);
    return () => clearInterval(interval);
  }, []);

  const fileUrl = useMemo(
    () => (pdfBuffer ? URL.createObjectURL(new Blob([pdfBuffer as BlobPart])) : undefined),
    [pdfBuffer],
  );

  const setValue = useCallback((path: (string | number)[], value: string) => {
    setContents((prev) => {
      const next: Record<string, unknown> = JSON.parse(JSON.stringify(prev));
      let cur: unknown = next;
      for (let i = 0; i < path.length - 1; i += 1) cur = (cur as Record<string, unknown>)[path[i] as string];
      (cur as Record<string, unknown>)[path[path.length - 1] as string] = value;
      return next;
    });
  }, []);

  const addRow = useCallback((loopKey: string, fields: string[]) => {
    setContents((prev) => {
      const arr = Array.isArray(prev[loopKey]) ? ([...prev[loopKey]] as Record<string, unknown>[]) : [];
      const row: Record<string, unknown> = {};
      for (const f of fields) row[f] = "";
      arr.push(row);
      return { ...prev, [loopKey]: arr };
    });
  }, []);

  const removeRow = useCallback((loopKey: string, index: number) => {
    setContents((prev) => {
      const arr = Array.isArray(prev[loopKey]) ? [...(prev[loopKey] as unknown[])] : [];
      arr.splice(index, 1);
      return { ...prev, [loopKey]: arr };
    });
  }, []);

  const handleCommit = async () => {
    if (!meta) return;
    setIsCommitting(true);
    try {
      const res = await fetch("/api/v1/syllabus/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: meta.templateId,
          courseId: meta.courseId || undefined,
          curriculumId: meta.curriculumId || undefined,
          contents,
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => res.statusText);
        let m = txt;
        try { m = JSON.parse(txt)?.error || txt; } catch {}
        throw new Error(m);
      }
      const data = await res.json().catch(() => ({}));
      const row = (data?.resources ?? data) as Record<string, unknown>;
      const nid = (row?.id as string) || "";
      toast.success("Draft created");
      onOpenChange(false);
      if (nid) {
        if (onCommitted) onCommitted(nid);
        else router.push(`/instructors/syllabi-list/${nid}`);
      } else router.refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(msg);
    } finally {
      setIsCommitting(false);
    }
  };

  const mappedEntries = Object.entries(contents);
  const hasMappedContent = mappedEntries.some(([, v]) =>
    Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim().length > 0 : false,
  );

  if (!meta) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full! sm:max-w-4xl! flex flex-col h-full p-0 gap-0">
        <SheetHeader className="text-left p-6 pb-4 border-b shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <SheetTitle className="text-lg">Review import</SheetTitle>
            {meta.stats ? (
              <Badge variant="secondary" className="font-normal">{`Parsed ${meta.stats.matched}/${meta.stats.fields} fields · ${meta.stats.tables} tables (${meta.stats.rows} rows)`}</Badge>
            ) : null}
          </div>
          <SheetDescription>
            {meta.templateName ? (
              <>Mapping onto <span className="font-medium text-foreground">{meta.templateName}</span>. Edit below before creating the draft.</>
            ) : (
              "Edit below before creating the draft."
            )}
          </SheetDescription>
          {meta.mappingPartial ? (
            <div className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
              <span className="flex items-start gap-2">
                <TriangleAlert className="size-4 shrink-0 mt-px" />
                <span>AI mapping did not fully complete — some sections may be missing. Edit fields manually or Cancel and retry.</span>
              </span>
            </div>
          ) : null}
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-6 pt-4">
          <Tabs defaultValue="fields" className="flex min-h-0 flex-1 flex-col">
            <TabsList className="shrink-0 self-start mb-3">
              <TabsTrigger value="fields">Fields</TabsTrigger>
              <TabsTrigger value="unmapped">Unmapped ({meta.unmapped.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="fields" className="min-h-0 flex-1 overflow-y-auto pr-1 mt-0 space-y-4">
              {!hasMappedContent ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No content was mapped{meta.mappingPartial ? " (AI mapping incomplete)" : ""}. Fill fields or create the draft and edit in the syllabus editor.
                </p>
              ) : (
                mappedEntries.map(([key, value]) => {
                  const label = key.replace(/^show_/, "").replace(/_/g, " ");
                  if (Array.isArray(value)) {
                    const fieldNames =
                      value.length > 0 && typeof value[0] === "object" && value[0] !== null
                        ? Object.keys(value[0] as Record<string, unknown>)
                        : [];
                    return (
                      <div key={key} className="rounded-lg border">
                        <div className="flex items-center justify-between border-b px-3 py-2">
                          <p className="text-sm font-medium capitalize">{label}</p>
                          <Badge variant="outline" className="text-[10px]">{value.length} rows</Badge>
                        </div>
                        <div className="space-y-3 p-3">
                          {value.map((row, ri) => (
                            <div key={ri} className="space-y-1.5 rounded-md border-l-2 pl-3 py-0.5">
                              <div className="flex items-center justify-between">
                                <p className="text-[11px] text-muted-foreground">Row {ri + 1}</p>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 px-1.5 text-destructive hover:text-destructive"
                                  onClick={() => removeRow(key, ri)}
                                >
                                  <Trash2 className="size-3" />
                                </Button>
                              </div>
                              {typeof row === "object" && row !== null
                                ? Object.entries(row as Record<string, unknown>).map(([fk, fv]) => (
                                    <div key={fk} className="space-y-0.5">
                                      <Label className="text-[10px] text-muted-foreground capitalize">{String(fk).replace(/_/g, " ")}</Label>
                                      <RichTextEditor
                                        value={String(fv ?? "")}
                                        onChange={(html) => setValue([key, ri, fk], html)}
                                        variant="inline"
                                      />
                                    </div>
                                  ))
                                : null}
                            </div>
                          ))}
                          {fieldNames.length ? (
                            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => addRow(key, fieldNames)}>
                              <PlusIcon className="size-3.5" /> Add row
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  }
                  if (typeof value !== "string") return null;
                  return (
                    <div key={key} className="space-y-1">
                      <Label className="capitalize">{label}</Label>
                      <RichTextEditor
                        value={value}
                        onChange={(html) => setValue([key], html)}
                      />
                    </div>
                  );
                })
              )}
            </TabsContent>

            <TabsContent value="unmapped" className="min-h-0 flex-1 overflow-y-auto pr-1 mt-0 space-y-2">
              {meta.unmapped.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {meta.mappingPartial
                    ? "No unmapped list was produced because AI mapping didn't finish. Retry the import for a detailed breakdown."
                    : "Everything in the document mapped onto the template."}
                </p>
              ) : (
                meta.unmapped.map((u, i) => (
                  <div key={i} className="space-y-0.5 rounded-md border p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{u.heading || "Untitled block"}</p>
                      <Badge variant="outline" className="shrink-0 text-[10px]">Not in template</Badge>
                    </div>
                    {u.excerpt ? <p className="line-clamp-3 text-xs text-muted-foreground">{u.excerpt}</p> : null}
                  </div>
                ))
              )}
            </TabsContent>
          </Tabs>

          {previewVisible ? (
            <div className="mt-3 flex flex-col overflow-hidden rounded-xl border bg-card/30 min-h-[300px] shrink-0">
              <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setPreviewVisible(false)}
                  className="h-7 px-2 text-xs"
                >
                  <EyeOff className="size-3.5" /> Hide
                </Button>
                <span className="ml-auto flex items-center gap-2">
                  {pdfLoading ? (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Spinner className="size-3" />
                      Loading...
                    </span>
                  ) : null}
                  {fileUrl && !pdfLoading && !pdfError ? (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        onClick={() => viewerRef.current?.zoomOut()}
                        aria-label="Zoom out"
                      >
                        <Minus className="size-3.5" />
                      </Button>
                      <span className="flex w-10 items-center justify-center text-xs font-medium tabular-nums text-foreground">
                        {Math.round(pdfState.scale * 100)}%
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        onClick={() => viewerRef.current?.zoomIn()}
                        aria-label="Zoom in"
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>
                  ) : null}
                </span>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">
                {pdfLoading ? (
                  <div className="flex h-full min-h-[260px] items-center justify-center text-sm text-muted-foreground">
                    <Spinner data-icon="inline-start" /> Generating preview...
                  </div>
                ) : pdfError ? (
                  <div className="flex h-full min-h-[260px] items-center justify-center px-6 text-center text-sm text-muted-foreground">
                    Preview unavailable — create the draft to review in the editor.
                  </div>
                ) : fileUrl ? (
                  <PdfViewer ref={viewerRef} fileUrl={fileUrl} />
                ) : (
                  <div className="flex h-full min-h-[260px] items-center justify-center text-sm text-muted-foreground">
                    Generating preview...
                  </div>
                )}
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => setPreviewVisible(true)}
              className="w-full shrink-0 mt-3"
            >
              <Eye className="size-4" /> Show Preview
            </Button>
          )}
        </div>

        <SheetFooter className="m-0! shrink-0 border-t bg-muted/50 p-4 flex sm:flex-row sm:justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isCommitting}>
            Cancel
          </Button>
          <Button onClick={handleCommit} disabled={isCommitting} className="gap-2 min-w-[130px]">
            {isCommitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
            {isCommitting ? "Creating..." : "Create Draft"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
