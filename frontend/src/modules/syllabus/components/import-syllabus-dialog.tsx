"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, FileUp } from "lucide-react";
import { FileUploadDropzone5 } from "@/shared/components/forms/file-upload-dropzone";
import { importSyllabusAction } from "@/modules/syllabus/actions/import-syllabus.action";
import { Button } from "@/shared/components/ui/button";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { ImportCourseSetupForm } from "./import-course-setup-form";
import { ImportProcessingProgress } from "./import-processing-progress";
import { ImportSubmitButton } from "./import-submit-button";
import { ProgramOutcomesReviewPanel } from "./program-outcomes-review-panel";
import type { ProgramOutcome } from "@/shared/types/template";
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
import type { CurriculumOption } from "@/modules/syllabus/types/curriculum";

export type TemplateOpt = Template & { version?: string | number };

function sortByLatest<T extends { updatedAt?: string; createdAt?: string }>(arr: T[]): T[] {
  return [...arr].sort(
    (a, b) =>
      new Date(b.updatedAt || b.createdAt || 0).getTime() -
      new Date(a.updatedAt || a.createdAt || 0).getTime(),
  );
}

export function ImportSyllabusDialog({
  triggerLabel = "Import from File",
  hideLabelOnMobile = false,
  variant = "outline",
  className,
  courseId: initialCourseId,
  curriculumId: initialCurriculumId,
  templateId: initialTemplateId,
  templates: templatesProp,
  curricula,
  onSuccess,
  selectedProgramOutcomeIds,
  choiceSelections,
  standardsRevision,
  sharedTemplate = false,
}: {
  triggerLabel?: string;
  hideLabelOnMobile?: boolean;
  variant?: "default" | "outline" | "secondary";
  className?: string;
  courseId?: string;
  curriculumId?: string;
  templateId?: string;
  templates: TemplateOpt[];
  curricula: CurriculumOption[];
  onSuccess?: (id: string) => void;
  selectedProgramOutcomeIds?: string[];
  choiceSelections?: Record<string, string[]>;
  standardsRevision?: string;
  sharedTemplate?: boolean;
}) {
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [pickedTemplateId, setPickedTemplateId] = useState(initialTemplateId || "");
  const courseId = initialCourseId ?? "";
  const curriculumId = initialCurriculumId ?? "";
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  // Effective template: user pick, else the active (or newest) template, resolved at render.
  const templates = sortByLatest(templatesProp);
  const defaultTemplate =
    templates.find((t) => t.status?.toLowerCase() === "active") ?? templates[0];
  const templateId = (sharedTemplate ? initialTemplateId : pickedTemplateId) || defaultTemplate?.id || "";

  // Course setup state if course is not found in DB
  const [courseSetupData, setCourseSetupData] = useState<{
    templateId: string;
    contents: Record<string, unknown>;
    detectedCourse?: {
      courseCode?: string;
      title?: string;
      units?: number;
    };
    suggestedCurriculumId?: string;
  } | null>(null);

  // Post-import PO review: the draft is created with the POs matched from the
  // imported document pre-selected; the instructor adjusts before entering the
  // edit workspace.
  const [poReview, setPoReview] = useState<{
    syllabusId: string;
    contents: Record<string, unknown>;
    availableOutcomes: ProgramOutcome[];
    preselectedIds: string[];
  } | null>(null);

  const finishNavigation = (syllabusId: string) => {
    setOpen(false);
    setPoReview(null);
    setCourseSetupData(null);
    setFile(null);
    setError("");
    if (onSuccess) onSuccess(syllabusId);
    else router.push(detailHref(syllabusId, { edit: true }));
  };

  // Route a freshly created draft into the PO review panel. Falls back to the
  // old direct navigation when the template has no program outcomes.
  const openPoReview = (
    syllabusId: string,
    usedTemplateId: string,
    contents: Record<string, unknown>,
    storedPos: { id: string; text: string }[] | undefined,
  ) => {
    const tpl = templates.find((t) => t.id === usedTemplateId);
    const available = tpl?.programOutcomes ?? [];
    if (available.length === 0) {
      finishNavigation(syllabusId);
      return;
    }
    const storedIds = new Set((storedPos ?? []).map((p) => p.id));
    const preselectedIds = available.filter((o) => storedIds.has(o.id)).map((o) => o.id);
    setPoReview({ syllabusId, contents, availableOutcomes: available, preselectedIds });
  };

  const handleSavePos = () => {
    if (!poReview) return;
    finishNavigation(poReview.syllabusId);
  };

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
        if (selectedProgramOutcomeIds?.length) fd.append("selectedProgramOutcomeIds", JSON.stringify(selectedProgramOutcomeIds));
        if (choiceSelections) fd.append("choiceSelections", JSON.stringify(choiceSelections));
        if (standardsRevision) fd.append("standardsRevision", standardsRevision);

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
            suggestedCurriculumId: (analysis.suggestedCurriculumId as string) || undefined,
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
          description: "Review the program outcomes matched from the import.",
        });
        const usedTemplateId = (r?.templateId as string) || templateId;
        openPoReview(
          newId,
          usedTemplateId,
          (r?.contents as Record<string, unknown>) || {},
          r?.selectedProgramOutcomes as { id: string; text: string }[] | undefined,
        );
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
            setPoReview(null);
          }
        }}
    >
      <DialogTrigger asChild>
        <Button
          variant={variant as unknown as "outline"}
          aria-label={hideLabelOnMobile ? triggerLabel : undefined}
          title={hideLabelOnMobile ? triggerLabel : undefined}
          className={cn("", className)}
        >
          <FileUp className="h-4 w-4" />
          <span className={hideLabelOnMobile ? "hidden sm:inline" : undefined}>
            {triggerLabel}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-w-xl sm:max-w-xl max-h-(--max-height-dialog) overflow-y-auto overflow-x-hidden"
        onPointerDownOutside={(e) => {
          if (isPending) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (isPending) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center">
            <FileUp className="h-5 w-5" />
            Import Syllabus from File
          </DialogTitle>
          <DialogDescription>
            Upload a PDF or DOCX file to map contents to a template.
          </DialogDescription>
        </DialogHeader>

        {isPending ? (
          <ImportProcessingProgress />
        ) : poReview ? (
          <ProgramOutcomesReviewPanel
            syllabusId={poReview.syllabusId}
            contents={poReview.contents}
            availableOutcomes={poReview.availableOutcomes}
            preselectedIds={poReview.preselectedIds}
            hint="Outcomes matched from your imported syllabus are pre-selected. Adjust the selection, then continue to the syllabus workspace."
            onFinish={finishNavigation}
          />
        ) : courseSetupData ? (
          <ImportCourseSetupForm
            courseSetupData={courseSetupData}
            curricula={curricula}
            onCancel={() => {
              setCourseSetupData(null);
              setError("");
            }}
            onCreated={(created) => {
              const stagedTemplateId = courseSetupData?.templateId || templateId;
              const stagedContents = courseSetupData?.contents || {};
              setCourseSetupData(null);
              setError("");
              openPoReview(
                created.id,
                stagedTemplateId,
                stagedContents,
                created.selectedProgramOutcomes,
              );
            }}
          />
        ) : (
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Template</Label>
              {sharedTemplate ? <p className="text-sm text-muted-foreground">Shared CCS template. Program settings and course grading are supplied automatically.</p> : <Select value={templateId} onValueChange={setPickedTemplateId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select template" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {templates.length === 0 ? (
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
                                size="sm" className="ml-1"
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
              </Select>}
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
            <ImportSubmitButton
              hasFile={Boolean(file)}
              hasTemplate={Boolean(templateId)}
              onImport={handleImport}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
