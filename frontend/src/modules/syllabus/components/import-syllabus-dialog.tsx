"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, Eye } from "lucide-react";
import { FileUploadDropzone5 } from "@/shared/components/forms/file-upload-dropzone";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { Button } from "@/shared/components/ui/button";
import { Spinner } from "@/shared/components/ui/spinner";
import { PdfViewer } from "@/shared/components/pdf-viewer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Badge } from "@/shared/components/ui/badge";
import { toast } from "sonner";
import type { Template } from "@/shared/types/template";

type TemplateOpt = Template & { version?: string | number };

function sortByLatest<T extends { updatedAt?: string; createdAt?: string }>(arr: T[]): T[] {
  return [...arr].sort(
    (a, b) =>
      new Date(b.updatedAt || b.createdAt || 0).getTime() -
      new Date(a.updatedAt || a.createdAt || 0).getTime(),
  );
}

function extractList<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  const d = data as Record<string, unknown>;
  const v = d?.resources ?? d?.data ?? d?.templates ?? d;
  if (Array.isArray(v)) return v as T[];
  return [];
}

export function ImportSyllabusDialog({
  triggerLabel = "Import from File",
  variant = "outline",
  courseId: initialCourseId,
  curriculumId: initialCurriculumId,
  templateId: initialTemplateId,
  templates: templatesProp,
  courses: _coursesProp,
  onSuccess,
}: {
  triggerLabel?: string;
  variant?: "default" | "outline" | "secondary";
  courseId?: string;
  curriculumId?: string;
  templateId?: string;
  templates?: Template[];
  courses?: unknown[];
  onSuccess?: (id: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [templateId, setTemplateId] = useState(initialTemplateId || "");
  const [courseId] = useState(initialCourseId || "");
  const [curriculumId] = useState(initialCurriculumId || "");
  const [templates, setTemplates] = useState<TemplateOpt[]>(
    () => (templatesProp ? sortByLatest(templatesProp as TemplateOpt[]) : []),
  );
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewContents, setPreviewContents] = useState<Record<string, unknown> | null>(null);
  const [reviewStage, setReviewStage] = useState(false);
  const [showPdf, setShowPdf] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [analyzeMeta, setAnalyzeMeta] = useState<{
    templateId: string;
    courseId: string;
    curriculumId: string;
    unmapped: { heading: string; excerpt: string }[];
    stats: { fields: number; matched: number; tables: number; rows: number } | null;
    editableContents: Record<string, unknown>;
  } | null>(null);
  const [previewCounts, setPreviewCounts] = useState<string>("");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState(false);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (templatesProp && templatesProp.length) setTemplates(sortByLatest(templatesProp as TemplateOpt[]));
  }, [templatesProp]);

  useEffect(() => {
    if (!open) return;
    setError("");
    if (!templatesProp || templatesProp.length === 0) {
      setTemplatesLoading(true);
      fetch("/api/v1/templates", { cache: "no-store" })
        .then((r) => {
          if (!r.ok) throw new Error(`Failed to load templates (${r.status})`);
          return r.json();
        })
        .then((d) => {
          const list = extractList<TemplateOpt>(d);
          const sorted = sortByLatest(list);
          setTemplates(sorted);
          if (!initialTemplateId && !templateId && sorted.length) {
            const active = sorted.find((t) => t.status?.toLowerCase() === "active") || sorted[0];
            if (active) setTemplateId(active.id);
          }
        })
        .catch(() => {
          toast.error("Failed to load templates");
        })
        .finally(() => setTemplatesLoading(false));
    } else if (!initialTemplateId && !templateId && templates.length) {
      const active = templates.find((t) => t.status?.toLowerCase() === "active") || templates[0];
      if (active) setTemplateId(active.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleFile = (f: File | null) => {
    if (!f) {
      setFile(null);
      return;
    }
    const ext = f.name.toLowerCase().split(".").pop();
    if (!["pdf", "docx"].includes(ext || "")) {
      const msg = "Only .pdf and .docx allowed";
      setError(msg);
      toast.error(msg);
      return;
    }
    if (f.size > 15 * 1024 * 1024) {
      const msg = "File too large (max 15MB)";
      setError(msg);
      toast.error(msg);
      return;
    }
    setError("");
    setFile(f);
    setPreviewId(null);
    setPreviewContents(null);
    setPreviewCounts("");
    setPdfError(false);
  };

  const generatePdfPreview = async (id: string, contents: Record<string, unknown>) => {
    setPdfLoading(true);
    setPdfError(false);
    try {
      const res = await fetch(`/pdf/syllabus/${id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents }),
      });
      if (!res.ok) throw new Error(`PDF preview failed (${res.status})`);
      const blob = await res.blob();
      setPdfUrl(URL.createObjectURL(blob));
    } catch {
      setPdfError(true);
    } finally {
      setPdfLoading(false);
    }
  };

  const handleImport = () => {
    if (!file) {
      toast.error("File is required");
      setError("File is required");
      return;
    }
    if (!templateId) {
      toast.error("Select a template (latest first)");
      setError("Select a template (latest first)");
      return;
    }
    const cid = courseId || initialCourseId || "";
    const cur = curriculumId || initialCurriculumId || "";
    setError("");
    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("templateId", templateId);
        if (cid) fd.append("courseId", cid);
        if (cur) fd.append("curriculumId", cur);
        const res = await fetch("/api/v1/syllabus/import", { method: "POST", body: fd });
        if (!res.ok) {
          const txt = await res.text().catch(() => res.statusText);
          let m = txt;
          try {
            m = JSON.parse(txt)?.error || txt;
          } catch {}
          throw new Error(m || "Import failed");
        }
        const data = await res.json().catch(() => ({}));
        const r = (data?.resources ?? data) as Record<string, unknown>;
        // Analyze contract: { templateId, courseId, curriculumId, contents, unmapped, stats }
        const contents = ((r?.contents as Record<string, unknown> | undefined) ??
          {}) as Record<string, unknown>;
        const unmappedRaw = (r?.unmapped ?? data?.unmapped ?? []) as {
          heading?: unknown;
          excerpt?: unknown;
        }[];
        const statsRaw = (r?.stats ?? null) as Record<string, number> | null;
        setAnalyzeMeta({
          templateId,
          courseId: typeof r?.courseId === "string" ? r.courseId : cid,
          curriculumId: typeof r?.curriculumId === "string" ? r.curriculumId : cur,
          unmapped: Array.isArray(unmappedRaw)
            ? unmappedRaw.map((u) => ({
                heading: typeof u?.heading === "string" ? u.heading : "",
                excerpt: typeof u?.excerpt === "string" ? u.excerpt : "",
              }))
            : [],
          stats:
            statsRaw && typeof statsRaw === "object"
              ? {
                  fields: Number(statsRaw.fields) || 0,
                  matched: Number(statsRaw.matched) || 0,
                  tables: Number(statsRaw.tables) || 0,
                  rows: Number(statsRaw.rows) || 0,
                }
              : null,
          editableContents: JSON.parse(
            JSON.stringify(contents),
          ) as Record<string, unknown>,
        });
        setShowPdf(false);
        if (pdfUrl) URL.revokeObjectURL(pdfUrl);
        setPdfUrl(null);
        setReviewStage(true);
        toast.success("Parsed — review before creating draft");
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        toast.error(msg);
      }
    });
  };

  const generatePdfPreviewFromTemplate = async () => {
    if (!analyzeMeta || pdfLoading) return;
    if (pdfUrl) {
      setShowPdf(true);
      return;
    }
    setPdfLoading(true);
    setPdfError(false);
    try {
      const res = await fetch("/api/v1/templates/" + analyzeMeta.templateId + "/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: analyzeMeta.editableContents, variant: "filled" }),
      });
      if (!res.ok) throw new Error("PDF preview failed (" + res.status + ")");
      const blob = await res.blob();
      setPdfUrl(URL.createObjectURL(blob));
      setShowPdf(true);
    } catch {
      setPdfError(true);
    } finally {
      setPdfLoading(false);
    }
  };

  function updateEditableContents(path: (string | number)[], value: string) {
    setAnalyzeMeta((prev) => {
      if (!prev) return prev;
      const next: Record<string, unknown> = JSON.parse(JSON.stringify(prev.editableContents));
      let cur: unknown = next;
      for (let i = 0; i < path.length - 1; i += 1) cur = (cur as Record<string, unknown>)[path[i] as string];
      (cur as Record<string, unknown>)[path[path.length - 1] as string] = value;
      return { ...prev, editableContents: next };
    });
  }

  const handleCommit = async () => {
    if (!analyzeMeta || !templateId) return;
    setIsCommitting(true);
    setError("");
    try {
      const res = await fetch("/api/v1/syllabus/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: analyzeMeta.templateId,
          courseId: analyzeMeta.courseId || undefined,
          curriculumId: analyzeMeta.curriculumId || undefined,
          contents: analyzeMeta.editableContents,
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => res.statusText);
        let m = txt;
        try {
          m = JSON.parse(txt)?.error || txt;
        } catch {}
        throw new Error(m);
      }
      const data = await res.json().catch(() => ({}));
      const row = (data?.resources ?? data) as Record<string, unknown>;
      const nid = (row?.id as string) || "";
      toast.success("Draft created");
      setOpen(false);
      resetPreview();
      if (nid) {
        if (onSuccess) onSuccess(nid);
        else router.push(`/instructors/syllabi-list/${nid}`);
      } else router.refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setIsCommitting(false);
    }
  };

  const resetPreview = () => {
    setPreviewId(null);
    setPreviewContents(null);
    setPreviewCounts("");
    setReviewStage(false);
    setAnalyzeMeta(null);
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    setPdfUrl(null);
    setPdfError(false);
    setFile(null);
    setError("");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) resetPreview();
      }}
    >
      <DialogTrigger asChild>
        <Button variant={variant as unknown as "outline"} className="gap-2">
          <FileUp className="h-4 w-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileUp className="h-5 w-5" />
            Import Syllabus from File
          </DialogTitle>
          <DialogDescription>
            Upload a PDF or DOCX to map its contents onto a template.
          </DialogDescription>
        </DialogHeader>

        {reviewStage && analyzeMeta ? (
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Template (latest first)</Label>
              <Select value={templateId} onValueChange={setTemplateId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={templatesLoading ? "Loading templates..." : "Select template"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {templatesLoading ? (
                      <div className="px-2 py-2 text-sm text-muted-foreground">Loading templates...</div>
                    ) : templates.length === 0 ? (
                      <div className="px-2 py-2 text-sm text-muted-foreground">No templates available</div>
                    ) : (
                      templates.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          <span className="flex items-center gap-2">
                            {t.name}
                            {(t as { version?: string | number }).version
                              ? ` — v${(t as { version?: string | number }).version}`
                              : ""}
                            {t.status ? (
                              <Badge
                                variant={
                                  (t.status.toLowerCase() === "active" ? "default" : "secondary") as
                                    | "default"
                                    | "secondary"
                                }
                                className="ml-1 text-[10px] px-1.5 py-0"
                              >
                                {t.status}
                              </Badge>
                            ) : null}
                          </span>
                        </SelectItem>
                      ))
                    )}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>File (PDF/DOCX, max 15MB)</Label>
              <FileUploadDropzone5
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                maxSize={15 * 1024 * 1024}
                maxFiles={1}
                multiple={false}
                label="Syllabus file"
                heading="Drop syllabus file here"
                subheading="PDF or DOCX, max 15MB"
                browseLabel="Browse Files"
                value={file ? [file] : []}
                onValueChange={(files) => handleFile(files[0] || null)}
                className="w-full max-w-none"
              />
            </div>

            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <p className="text-xs text-muted-foreground">
              PDF or DOCX up to 15MB. Content will be mapped via AI onto template structure.
            </p>
            <Button onClick={handleImport} disabled={isPending || !file || !templateId} className="w-full gap-2">
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              {isPending ? "Importing..." : "Import & Create Draft"}
            </Button>
          </div>
        ) : analyzeMeta ? (
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-medium">Review import</p>
                <p className="text-xs text-muted-foreground">Check what mapped onto the template before creating the draft.</p>
              </div>
              {analyzeMeta.stats ? (
                <Badge variant="secondary">{`Parsed ${analyzeMeta.stats.matched} of ${analyzeMeta.stats.fields} fields · ${analyzeMeta.stats.tables} tables (${analyzeMeta.stats.rows} rows)`}</Badge>
              ) : null}
            </div>

            {showPdf ? (
              pdfLoading ? (
                <div className="flex h-[400px] items-center justify-center gap-2 rounded-md border text-sm text-muted-foreground">
                  <Spinner data-icon="inline-start" /> Generating preview...
                </div>
              ) : pdfUrl ? (
                <div className="h-[400px] overflow-hidden rounded-md border bg-muted/40">
                  <PdfViewer fileUrl={pdfUrl} />
                </div>
              ) : (
                <div className="flex h-[200px] items-center justify-center rounded-md border px-6 text-center text-sm text-muted-foreground">
                  Preview unavailable — create the draft to review in the editor.
                </div>
              )
            ) : (
              <Tabs defaultValue="mapped" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="mapped">Mapped fields</TabsTrigger>
                  <TabsTrigger value="unmapped">Unmapped ({analyzeMeta.unmapped.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="mapped" className="max-h-[320px] space-y-3 overflow-y-auto pr-1">
                  {Object.entries(analyzeMeta.editableContents).filter(([, v]) =>
                    Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim().length > 0 : false
                  ).length === 0 ? (
                    <p className="text-sm text-muted-foreground py-6 text-center">No content was mapped from the file.</p>
                  ) : (
                    Object.entries(analyzeMeta.editableContents).map(([key, value]) => {
                      const label = key.replace(/^show_/, "").replace(/_/g, " ");
                      if (Array.isArray(value)) {
                        return (
                          <div key={key} className="space-y-2 rounded-md border p-3">
                            <p className="text-xs font-medium capitalize">{label}</p>
                            {value.map((row, ri) => (
                              <div key={ri} className="space-y-1.5 rounded border-l-2 pl-2">
                                <p className="text-[11px] text-muted-foreground">Row {ri + 1}</p>
                                {typeof row === "object" && row !== null
                                  ? Object.entries(row as Record<string, unknown>).map(([fk, fv]) => (
                                      <div key={fk} className="space-y-0.5">
                                        <Label className="text-[10px] text-muted-foreground capitalize">{String(fk).replace(/_/g, " ")}</Label>
                                        <Textarea
                                          rows={1}
                                          className="min-h-[32px] text-xs"
                                          value={String(fv ?? "")}
                                          onChange={(e: { target: { value: string } }) => updateEditableContents([key, ri, fk], e.target.value)}
                                        />
                                      </div>
                                    ))
                                  : null}
                              </div>
                            ))}
                          </div>
                        );
                      }
                      if (typeof value !== "string" || !value.trim()) return null;
                      return (
                        <div key={key} className="space-y-1">
                          <Label className="capitalize">{label}</Label>
                          <Textarea
                            rows={value.length > 120 ? 3 : 1}
                            value={value}
                            onChange={(e: { target: { value: string } }) => updateEditableContents([key], e.target.value)}
                          />
                        </div>
                      );
                    })
                  )}
                </TabsContent>
                <TabsContent value="unmapped" className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
                  {analyzeMeta.unmapped.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">Everything mapped onto the template.</p>
                  ) : (
                    analyzeMeta.unmapped.map((u, i) => (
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
            )}

            <DialogFooter className="flex gap-2 sm:justify-between">
              <Button
                variant="outline"
                onClick={() => {
                  if (showPdf) {
                    setShowPdf(false);
                    return;
                  }
                  void generatePdfPreviewFromTemplate();
                }}
                disabled={isCommitting || pdfLoading}
                className="gap-2"
              >
                <Eye className="h-4 w-4" /> {showPdf ? "Hide PDF" : "Preview PDF"}
              </Button>
              <div className="flex flex-1 gap-2 sm:justify-end">
                <Button variant="outline" onClick={resetPreview} disabled={isCommitting}>
                  Cancel
                </Button>
                <Button onClick={handleCommit} disabled={isCommitting} className="gap-2 min-w-[130px]">
                  {isCommitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {isCommitting ? "Creating..." : "Create Draft"}
                </Button>
              </div>
            </DialogFooter>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
