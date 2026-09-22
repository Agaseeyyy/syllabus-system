"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, FileUp, Loader2 } from "lucide-react";
import { FileUploadDropzone5 } from "@/shared/components/forms/file-upload-dropzone";
import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";
import { importSyllabusAction } from "@/modules/syllabus/actions/import-syllabus.action";
import { Button } from "@/shared/components/ui/button";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { Input } from "@/shared/components/ui/input";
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
  courses: _coursesProp,
  onSuccess,
}: {
  triggerLabel?: string;
  variant?: "default" | "outline" | "secondary";
  className?: string;
  courseId?: string;
  curriculumId?: string;
  templateId?: string;
  templates?: Template[];
  courses?: unknown[];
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
  const [newCourseCode, setNewCourseCode] = useState("");
  const [newCourseTitle, setNewCourseTitle] = useState("");
  const [newCourseUnits, setNewCourseUnits] = useState(3);
  const [newCurriculumId, setNewCurriculumId] = useState("");
  const [newYearLevel, setNewYearLevel] = useState(1);
  const [newSemester, setNewSemester] = useState("1st Semester");
  const [curriculaList, setCurriculaList] = useState<{ id: string; name: string }[]>([]);
  const [isSubmittingNewCourse, setIsSubmittingNewCourse] = useState(false);

  const handleCommitWithNewCourse = async () => {
    if (!courseSetupData) return;
    if (!newCourseCode.trim() || !newCourseTitle.trim() || !newCurriculumId) {
      setError("Enter the course code and title, and select a curriculum.");
      return;
    }
    setIsSubmittingNewCourse(true);
    setError("");
    try {
      const res = await fetch("/api/v1/syllabus/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: courseSetupData.templateId,
          contents: courseSetupData.contents,
          newCourse: {
            courseCode: newCourseCode.trim(),
            title: newCourseTitle.trim(),
            units: Number(newCourseUnits) || 3,
            curriculumId: newCurriculumId,
            yearLevel: [Number(newYearLevel) || 1],
            semester: newSemester,
          },
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => res.statusText);
        let m = txt;
        try {
          const parsed = JSON.parse(txt);
          m = parsed.error || parsed.message || txt;
        } catch {}
        throw new Error(m);
      }
      const data = await res.json().catch(() => ({}));
      const row = (data?.resources ?? data) as Record<string, unknown>;
      const newId = (row?.id as string) || "";
      toast.success("Created course and imported syllabus draft.");
      setOpen(false);
      setCourseSetupData(null);
      setFile(null);
      if (newId) {
        if (onSuccess) onSuccess(newId);
        else router.push(detailHref(newId, { edit: true }));
      } else {
        router.refresh();
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingNewCourse(false);
    }
  };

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
          setNewCourseCode(det.courseCode || "");
          setNewCourseTitle(det.title || "");
          setNewCourseUnits(det.units || 3);

          try {
            const currsRes = await fetch("/api/v1/curriculums");
            if (currsRes.ok) {
              const currs = await currsRes.json();
              if (Array.isArray(currs) && currs.length > 0) {
                setCurriculaList(currs);
                setNewCurriculumId(currs[0].id);
              }
            }
          } catch (_) {}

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
          <div className="space-y-4 py-2">
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <AlertCircle className="size-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div className="flex-1 space-y-1">
                <p className="font-semibold">Course not found in database</p>
                <p className="text-muted-foreground">
                  The uploaded syllabus contains course details that do not match existing records. Verify the details and select a curriculum to create the course.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Course Code</Label>
                <Input
                  value={newCourseCode}
                  onChange={(e) => setNewCourseCode(e.target.value)}
                  placeholder="e.g. IT 311"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Credit Units</Label>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={newCourseUnits}
                  onChange={(e) => setNewCourseUnits(Number(e.target.value) || 3)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Course Title</Label>
              <Input
                value={newCourseTitle}
                onChange={(e) => setNewCourseTitle(e.target.value)}
                placeholder="e.g. Web Development"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Curriculum</Label>
              <Select value={newCurriculumId} onValueChange={setNewCurriculumId}>
                <SelectTrigger className="w-full h-9 text-xs">
                  <SelectValue placeholder="Select curriculum" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {curriculaList.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Year Level</Label>
                <Select value={String(newYearLevel)} onValueChange={(v) => setNewYearLevel(Number(v))}>
                  <SelectTrigger className="w-full h-9 text-xs">
                    <SelectValue placeholder="Year level" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1" className="text-xs">1st Year</SelectItem>
                    <SelectItem value="2" className="text-xs">2nd Year</SelectItem>
                    <SelectItem value="3" className="text-xs">3rd Year</SelectItem>
                    <SelectItem value="4" className="text-xs">4th Year</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Semester</Label>
                <Select value={newSemester} onValueChange={setNewSemester}>
                  <SelectTrigger className="w-full h-9 text-xs">
                    <SelectValue placeholder="Semester" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1st Semester" className="text-xs">1st Semester</SelectItem>
                    <SelectItem value="2nd Semester" className="text-xs">2nd Semester</SelectItem>
                    <SelectItem value="Summer" className="text-xs">Summer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {error ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive flex items-center gap-2">
                <AlertCircle className="size-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setCourseSetupData(null);
                  setError("");
                }}
                disabled={isSubmittingNewCourse}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleCommitWithNewCourse}
                disabled={isSubmittingNewCourse}
                className="gap-1.5"
              >
                {isSubmittingNewCourse ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    Creating and importing…
                  </>
                ) : (
                  <>
                    <FileUp className="size-3.5" />
                    Create Course and Import Syllabus
                  </>
                )}
              </Button>
            </div>
          </div>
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
