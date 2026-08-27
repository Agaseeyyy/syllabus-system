"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, Eye } from "lucide-react";
import { FileUploadDropzone5 } from "@/shared/components/forms/file-upload-dropzone";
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
      const msg = "File is required";
      setError(msg);
      toast.error(msg);
      return;
    }
    if (!templateId) {
      const msg = "Select a template (latest first)";
      setError(msg);
      toast.error(msg);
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
            const j = JSON.parse(txt);
            m = j?.error || j?.message || txt;
          } catch {}
          throw new Error(m || "Import failed");
        }
        const data = await res.json().catch(() => ({}));
        const syllabus = (data?.resources ?? data) as Record<string, unknown>;
        const nid =
          (syllabus?.id as string) ||
          (data?.id as string) ||
          ((data?.syllabus as Record<string, unknown>)?.id as string) ||
          null;
        const contents = (syllabus?.contents ??
          (data?.contents as unknown) ??
          ((syllabus?.syllabus as Record<string, unknown>)?.contents as unknown) ??
          ((data?.resources as Record<string, unknown>)?.contents as unknown) ??
          {}) as Record<string, unknown>;
        let varCount = 0;
        let loopCount = 0;
        let loopRows = 0;
        if (contents && typeof contents === "object") {
          for (const v of Object.values(contents)) {
            if (Array.isArray(v)) {
              loopCount += 1;
              loopRows += v.length;
            } else if (typeof v === "string") {
              varCount += 1;
            } else if (v != null && typeof v === "object") {
              varCount += 1;
            }
          }
        }
        const counts = loopCount
          ? `Parsed ${varCount} variables, ${loopCount} loops${loopRows ? ` (${loopRows} rows)` : ""}`
          : contents && Object.keys(contents as object).length
            ? `${Object.keys(contents as object).length} fields mapped`
            : "Parsed successfully";
        setPreviewContents(contents && typeof contents === "object" ? (contents as Record<string, unknown>) : {});
        setPreviewCounts(counts);
        setPreviewId(nid);
        toast.success("Syllabus imported — preview below");
        if (nid) void generatePdfPreview(nid, contents);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        toast.error(msg);
      }
    });
  };

  const resetPreview = () => {
    setPreviewId(null);
    setPreviewContents(null);
    setPreviewCounts("");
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
            Upload a PDF or DOCX. Content will be mapped onto the template via AI and created as DRAFT. File is
            scanned temporarily and deleted after mapping.
          </DialogDescription>
        </DialogHeader>

        {!previewId ? (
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
        ) : (
          <div className="space-y-4 py-2">
            <div className="rounded-md bg-muted p-3 text-sm space-y-1">
              <p className="font-medium flex items-center gap-2">
                <Eye className="h-4 w-4" /> Import successful — Draft created
              </p>
              <div className="flex gap-2 flex-wrap">
                <Badge variant="secondary">{previewCounts}</Badge>
                {previewId ? (
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {previewId.slice(0, 8)}…
                  </Badge>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                File was scanned temporarily and deleted after mapping. Draft is DRAFT status.
              </p>
            </div>

            {pdfLoading ? (
              <div className="flex h-[400px] items-center justify-center gap-2 rounded-md border text-sm text-muted-foreground">
                <Spinner data-icon="inline-start" />
                Generating preview...
              </div>
            ) : pdfError ? (
              <div className="flex h-[400px] items-center justify-center rounded-md border px-6 text-center text-sm text-muted-foreground">
                Preview unavailable — open the draft to review.
              </div>
            ) : pdfUrl ? (
              <div className="h-[400px] overflow-hidden rounded-md border bg-muted/40">
                <PdfViewer fileUrl={pdfUrl} />
              </div>
            ) : null}

            <DialogFooter className="flex gap-2 sm:justify-between">
              <Button
                onClick={() => {
                  if (previewId) {
                    if (onSuccess) onSuccess(previewId);
                    else router.push(`/instructors/syllabi-list/${previewId}`);
                  }
                }}
                className="flex-1 gap-2"
              >
                <Eye className="h-4 w-4" />
                View Draft
              </Button>
              <Button variant="outline" onClick={resetPreview} className="flex-1">
                Import Another
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
