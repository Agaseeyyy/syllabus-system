"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2 } from "lucide-react";
import { FileUploadDropzone5 } from "@/shared/components/forms/file-upload-dropzone";
import { ImportReviewSheet, type ImportReviewMeta } from "./import-review-sheet";
import { Button } from "@/shared/components/ui/button";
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
  const [reviewMeta, setReviewMeta] = useState<ImportReviewMeta | null>(null);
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
        // Analyze contract: { templateId, courseId, curriculumId, contents, unmapped, stats, mappingPartial }
        const contents = ((r?.contents as Record<string, unknown> | undefined) ??
          {}) as Record<string, unknown>;
        const unmappedRaw = (r?.unmapped ?? data?.unmapped ?? []) as {
          heading?: unknown;
          excerpt?: unknown;
        }[];
        const statsRaw = (r?.stats ?? null) as Record<string, number> | null;
        const selected = templates.find((t) => t.id === templateId);
        setReviewMeta({
          templateId,
          templateName: selected?.name,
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
          mappingPartial: Boolean(r?.mappingPartial),
          editableContents: JSON.parse(
            JSON.stringify(contents),
          ) as Record<string, unknown>,
        });
        toast.success("Parsed — review before creating draft");
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        toast.error(msg);
      }
    });
  };

  const resetPreview = () => {
    setReviewMeta(null);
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
            {isPending ? "Importing..." : "Import & Review"}
          </Button>
        </div>

        <ImportReviewSheet
          open={Boolean(reviewMeta)}
          onOpenChange={(v) => {
            if (!v) resetPreview();
          }}
          meta={reviewMeta}
          onCommitted={(nid) => {
            setOpen(false);
            resetPreview();
            if (onSuccess) onSuccess(nid);
            else router.push(`/instructors/syllabi-list/${nid}`);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
