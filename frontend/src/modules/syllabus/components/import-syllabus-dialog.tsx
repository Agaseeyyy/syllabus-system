"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, FileUp } from "lucide-react";
import { FileUploadDropzone5 } from "@/shared/components/forms/file-upload-dropzone";
import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";
import { importSyllabusAction } from "@/modules/syllabus/actions/import-syllabus.action";
import { Button } from "@/shared/components/ui/button";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { ImportCourseSetupForm } from "./import-course-setup-form";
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
import { cn } from "@/shared/utils/utils";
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
  className,
  courseId: initialCourseId,
  curriculumId: initialCurriculumId,
  templateId: initialTemplateId,
  templates: templatesProp,
  onSuccess,
}: {
  triggerLabel?: string;
  variant?: "default" | "outline" | "secondary";
  className?: string;
  courseId?: string;
  curriculumId?: string;
  templateId?: string;
  templates?: Template[];
  onSuccess?: (id: string) => void;
}) {
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [templateId, setTemplateId] = useState(initialTemplateId || "");
  const [courseId] = useState(initialCourseId || "");
  const [curriculumId] = useState(initialCurriculumId || "");
  const [templates, setTemplates] = useState<TemplateOpt[]>(
    () => (templatesProp ? sortByLatest(templatesProp as TemplateOpt[]) : []),
  );
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  // Course setup state if course is not found in DB
  const [courseSetupData, setCourseSetupData] = useState<{
    templateId: string;
    contents: Record<string, unknown>;
    detectedCourse?: {
      courseCode?: string;
      title?: string;
      units?: number;
    };
  } | null>(null);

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
          if (!r.ok) throw new Error(`Could not load templates (${r.status}).`);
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
          toast.error("Could not load templates. Try again.");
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
      const msg = "Upload only .pdf and .docx files.";
      setError(msg);
      toast.error(msg);
      return;
    }
    if (f.size > 15 * 1024 * 1024) {
      const msg = "File exceeds the 15 MB limit.";
      setError(msg);
      toast.error(msg);
      return;
    }
    setError("");
    setFile(f);
  };

  const handleImport = () => {
    if (!file) {
      toast.error("Select a file to import.");
      setError("Select a file to import.");
      return;
    }
    if (!templateId) {
      toast.error("Select a template first.");
      setError("Select a template first.");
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

        const result = await importSyllabusAction(fd);
        if (!result.success) {
          throw new Error(result.error || "Could not import syllabus. Try again.");
        }

        const data = result.data as Record<string, unknown>;
        const r = (data?.resources ?? data) as Record<string, unknown>;

        if (r?.courseNotFound || data?.courseNotFound) {
          const analysis = (r?.analysis || r || data) as Record<string, unknown>;
          const det = (analysis.detectedCourse || {}) as { courseCode?: string; title?: string; units?: number };
          setCourseSetupData({
            templateId: (analysis.templateId as string) || templateId,
            contents: (analysis.contents as Record<string, unknown>) || {},
            detectedCourse: det,
          });

          toast.info("Course not found in database", {
            description: "Verify curriculum placement and course details to create the course.",
          });
          return;
        }

        const newId = (r?.id as string) || (data?.id as string) || "";

        if (!newId) {
          const errMsg =
            (data?.message as string) ||
            (data?.error as string) ||
            "Could not create draft: no syllabus ID returned by server.";
          throw new Error(errMsg);
        }

        toast.success("Created syllabus draft.", {
          description: "Mapped contents into the draft syllabus.",
        });

        setOpen(false);
        setFile(null);
        setError("");

        if (onSuccess) {
          onSuccess(newId);
        } else {
          router.push(detailHref(newId, { edit: true }));
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        toast.error(msg);
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (isPending) return;
        setOpen(v);
        if (!v) {
          setFile(null);
          setError("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant={variant as unknown as "outline"} className={cn("gap-2", className)}>
          <FileUp className="h-4 w-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-w-xl sm:max-w-xl max-h-[85vh] overflow-y-auto overflow-x-hidden"
        onPointerDownOutside={(e) => {
          if (isPending) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (isPending) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileUp className="h-5 w-5" />
            Import Syllabus from File
          </DialogTitle>
          <DialogDescription>
            Upload a PDF or DOCX file to map contents to a template.
          </DialogDescription>
        </DialogHeader>

        {isPending ? (
          <div className="py-3 space-y-4">
            <ProcessingStepProgress
              title="Importing and Analyzing Syllabus"
              subtitle="SAM extracts document content and maps it to the selected template."
              steps={[
                {
                  label: "Uploading document",
                  description: "Transferring file to server",
                },
                {
                  label: "Extracting sections and tables",
                  description: "Parsing paragraphs and table data",
                },
                {
                  label: "Mapping content to template",
                  description: "Matching syllabus content to template variables and loops",
                },
                {
                  label: "Synchronizing course details",
                  description: "Applying academic year, semester, and course data",
                },
                {
                  label: "Creating draft syllabus",
                  description: "Preparing syllabus editor workspace",
                },
              ]}
              stepIntervals={[2500, 4500, 7500, 9000]}
              className="border-primary/20 bg-primary/5 shadow-xs"
            />
            <p className="text-center text-xs text-muted-foreground">
              Keep this dialog open. The system will open the syllabus editor when ready.
            </p>
          </div>
        ) : courseSetupData ? (
          <ImportCourseSetupForm
            courseSetupData={courseSetupData}
            onCancel={() => {
              setCourseSetupData(null);
              setError("");
            }}
            onCreated={(newId) => {
              setOpen(false);
              setCourseSetupData(null);
              setFile(null);
              if (newId) {
                if (onSuccess) onSuccess(newId);
                else router.push(detailHref(newId, { edit: true }));
              } else {
                router.refresh();
              }
            }}
          />
        ) : (
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Template</Label>
              <Select value={templateId} onValueChange={setTemplateId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={templatesLoading ? "Loading templates…" : "Select template"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {templatesLoading ? (
                      <div className="px-2 py-2 text-sm text-muted-foreground">Loading templates…</div>
                    ) : templates.length === 0 ? (
                      <div className="px-2 py-2 text-sm text-muted-foreground">No templates available.</div>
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
                                className="ml-1 text-xs px-1.5 py-0"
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

            <div className="space-y-2 min-w-0 [&_[data-slot=file-upload-metadata]_span]:whitespace-normal [&_[data-slot=file-upload-metadata]_span]:break-all">
              <Label>File (PDF/DOCX, max 15MB)</Label>
              <FileUploadDropzone5
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                maxSize={15 * 1024 * 1024}
                maxFiles={1}
                multiple={false}
                label="Syllabus file"
                heading="Drop syllabus file here"
                subheading="PDF or DOCX (max 15 MB)"
                browseLabel="Browse Files"
                value={file ? [file] : []}
                onValueChange={(files) => handleFile(files[0] || null)}
                className="w-full max-w-none"
              />
            </div>

            {error ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <div className="flex-1 font-medium leading-relaxed">{error}</div>
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">
              PDF or DOCX up to 15 MB. The AI maps content to the template structure.
            </p>
            {!file || !templateId ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="w-full inline-flex">
                    <Button
                      disabled
                      className="w-full gap-2 opacity-60"
                    >
                      <FileUp className="h-4 w-4" />
                      <span>Import and Open Draft</span>
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6}>
                  {!file && !templateId
                    ? "Upload a syllabus file and select a template to continue."
                    : !file
                      ? "Upload a syllabus file to continue."
                      : "Select a template to continue."}
                </TooltipContent>
              </Tooltip>
            ) : (
              <Button
                onClick={handleImport}
                className="w-full gap-2 cursor-pointer"
              >
                <FileUp className="h-4 w-4" />
                <span>Import and Open Draft</span>
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
