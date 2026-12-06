"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, FileUp } from "lucide-react";
import { FileUploadDropzone5 } from "@/shared/components/forms/file-upload-dropzone";
import {
  getImportSyllabusJobAction,
  startImportSyllabusAction,
} from "@/modules/syllabus/actions/import-syllabus.action";
import type { ImportProgress, ImportTiming } from "@/modules/syllabus/types/import";
import { Button } from "@/shared/components/ui/button";
import { useSyllabusDetailBase } from "@/shared/hooks/use-syllabus-detail-href";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { ImportCourseSelectionForm, type ImportCourseDecisionData } from "./import-course-selection-form";
import { ImportProcessingProgress } from "./import-processing-progress";
import { ImportSubmitButton } from "./import-submit-button";
import { Label } from "@/shared/components/ui/label";
import { toast } from "sonner";
import { cn } from "@/shared/utils/utils";
import type { Template } from "@/shared/types/template";
import type { ProgramPlanOption } from "@/modules/syllabus/types/program-plan";

export type TemplateOpt = Template & { version?: string | number };

const UPLOAD_PROGRESS: ImportProgress = {
  steps: ["Uploading document"],
  done: [],
  current: "Uploading document",
  total: 1,
  detail: "Transferring the file to the server.",
};

export function ImportSyllabusDialog({
  triggerLabel = "Import from File",
  hideLabelOnMobile = false,
  variant = "outline",
  className,
  courseId: initialCourseId,
  programId: initialProgramPlanId,
  templateId: initialTemplateId,
  onSuccess,
  selectedProgramOutcomeIds,
  choiceSelections,
  standardsRevision,
}: {
  triggerLabel?: string;
  hideLabelOnMobile?: boolean;
  variant?: "default" | "outline" | "secondary";
  className?: string;
  courseId?: string;
  programId?: string;
  templateId?: string;
  templates: TemplateOpt[];
  programPlans: ProgramPlanOption[];
  onSuccess?: (id: string) => void;
  selectedProgramOutcomeIds?: string[];
  choiceSelections?: Record<string, string[]>;
  standardsRevision?: string;
  sharedTemplate?: boolean;
}) {
  const router = useRouter();
  const detailBase = useSyllabusDetailBase();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const courseId = initialCourseId ?? "";
  const programId = initialProgramPlanId ?? "";
  const [error, setError] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [importTiming, setImportTiming] = useState<ImportTiming | null>(null);

  // Course decision pending: the first pass returns before any AI mapping
  // when the document code is missing, unknown, or differs from the selected
  // course. The uploaded file stays in state so confirming a choice re-runs
  // the import with the same file.
  const [courseSetupData, setCourseSetupData] = useState<ImportCourseDecisionData | null>(null);
  const [courseDecisionId, setCourseDecisionId] = useState(0);

  const finishNavigation = (syllabusId: string) => {
    setOpen(false);
    setCourseSetupData(null);
    setFile(null);
    setError("");
    setImportProgress(null);
    setImportTiming(null);
    if (onSuccess) onSuccess(syllabusId);
    else router.push(`${detailBase}/create-syllabus?importedDraftId=${encodeURIComponent(syllabusId)}`);
  };

  const handleFile = (f: File | null) => {
    if (!f) {
      setFile(null);
      return;
    }
    const ext = f.name.toLowerCase().split(".").pop();
    if (ext !== "docx" || f.type === "application/pdf") {
      const msg = "Upload only .docx files.";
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

  // One import run for both passes. The first pass sends no override; the
  // override is appended only by handleChooseCourse after the user confirms
  // a course in the decision panel. Errors leave any decision panel and the
  // selected file untouched so the user can retry.
  const runImport = async (choice?: {
    courseId: string;
    programId: string;
    allowCourseOverride: true;
  }) => {
    if (!file) {
      toast.error("Select a file to import.");
      setError("Select a file to import.");
      return;
    }
    const cid = choice?.courseId || courseId || initialCourseId || "";
    const cur = choice?.programId || programId || initialProgramPlanId || "";
    setError("");
    setImportProgress(UPLOAD_PROGRESS);
    setImportTiming(null);
    setIsPending(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (cid) fd.append("courseId", cid);
      if (cur) fd.append("programId", cur);
      if (choice?.allowCourseOverride) fd.append("allowCourseOverride", "true");
      if (selectedProgramOutcomeIds?.length)
        fd.append("selectedProgramOutcomeIds", JSON.stringify(selectedProgramOutcomeIds));
      if (choiceSelections && Object.keys(choiceSelections).length)
        fd.append("choiceSelections", JSON.stringify(choiceSelections));
      if (standardsRevision) fd.append("standardsRevision", standardsRevision);

      const started = await startImportSyllabusAction(fd);
      if (!started.success) {
        throw new Error(started.error || "Could not import syllabus. Try again.");
      }
      if (started.progress) setImportProgress(started.progress);
      if (started.timing !== undefined) setImportTiming(started.timing);

      let resultData: unknown = null;
      let consecutivePollErrors = 0;
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const polled = await getImportSyllabusJobAction(started.jobId);
        if (!polled.success) {
          consecutivePollErrors += 1;
          if (consecutivePollErrors < 5) continue;
          throw new Error(polled.error || "Lost contact with the import job. Try again.");
        }
        consecutivePollErrors = 0;
        if (polled.progress) setImportProgress(polled.progress);
        if (polled.timing !== undefined) setImportTiming(polled.timing);
        if (polled.status === "failed") {
          throw new Error(polled.error || "Could not import syllabus. Try again.");
        }
        if (polled.status === "done") {
          resultData = polled.result;
          break;
        }
      }

      const data = (resultData ?? {}) as Record<string, unknown>;
      const r = (data.resources ?? data ?? {}) as Record<string, unknown>;
      const analysis = (r.analysis || r || data) as Record<string, unknown>;

      if (
        analysis?.requiresCourseDecision ||
        analysis?.courseNotFound ||
        analysis?.courseCodeMissing ||
        analysis?.courseMismatch
      ) {
        setCourseSetupData({
          templateId: (analysis.templateId as string) || initialTemplateId || "",
          detectedCourse: (analysis.detectedCourse ||
            {}) as ImportCourseDecisionData["detectedCourse"],
          selectedCourse: (analysis.selectedCourse ||
            null) as ImportCourseDecisionData["selectedCourse"],
          availableCourses:
            (analysis.availableCourses as ImportCourseDecisionData["availableCourses"]) || [],
          courseNotFound: Boolean(analysis.courseNotFound),
          courseCodeMissing: Boolean(analysis.courseCodeMissing),
          courseMismatch: Boolean(analysis.courseMismatch),
          requiresCourseDecision: Boolean(analysis.requiresCourseDecision),
        });
        setCourseDecisionId((id) => id + 1);

        if (analysis.courseMismatch) {
          toast.info("Course code mismatch", {
            description:
              "Review the document course and the selected course, then choose how to continue.",
          });
        } else if (analysis.courseCodeMissing) {
          toast.info("Course code not found in document", {
            description: "Select an assigned course before mapping continues.",
          });
        } else {
          toast.info("Course not found in database", {
            description:
              "Select an assigned course or ask your Program Chair to update the catalog.",
          });
        }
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
      finishNavigation(newId);
    } catch (e) {
      setImportProgress(null);
      setImportTiming(null);
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setIsPending(false);
    }
  };

  const handleImport = () => {
    void runImport();
  };

  const handleChooseCourse = (choice: { courseId: string; programId: string }) => {
    void runImport({ ...choice, allowCourseOverride: true });
  };

  return (
    <Dialog
      open={open}
        onOpenChange={(v) => {
          if (isPending) return;
          setOpen(v);
          if (!v) {
            setFile(null);
            setCourseSetupData(null);
            setError("");
            setImportProgress(null);
            setImportTiming(null);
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
        className="grid-cols-1 min-w-0 w-(--width-dialog-flush) max-w-xl sm:max-w-xl max-h-(--max-height-dialog) overflow-y-auto overflow-x-hidden"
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
            Upload a DOCX file to map contents to a template.
          </DialogDescription>
        </DialogHeader>

        {courseSetupData ? (
          // Keep the panel mounted (hidden) during the second pass so a
          // failed retry returns to the same decision with its selection
          // intact; the processing progress replaces it visually meanwhile.
          <>
            {isPending ? <ImportProcessingProgress progress={importProgress ?? UPLOAD_PROGRESS} timing={importTiming} /> : null}
            <div className={isPending ? "hidden" : undefined}>
              <ImportCourseSelectionForm
                key={courseDecisionId}
                courseSetupData={courseSetupData}
                submissionError={error}
                isSubmitting={isPending}
                onCancel={() => {
                  setCourseSetupData(null);
                  setError("");
                  setImportProgress(null);
                  setImportTiming(null);
                }}
                onChooseCourse={handleChooseCourse}
              />
            </div>
          </>
        ) : isPending ? (
          <ImportProcessingProgress progress={importProgress ?? UPLOAD_PROGRESS} timing={importTiming} />
        ) : (
          <div className="space-y-4 py-2">
            <div className="space-y-2 min-w-0 [&_[data-slot=file-upload-metadata]_span]:whitespace-normal [&_[data-slot=file-upload-metadata]_span]:break-all">
              <Label>File (DOCX, max 15MB)</Label>
              <FileUploadDropzone5
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                maxSize={15 * 1024 * 1024}
                maxFiles={1}
                multiple={false}
                label="Syllabus file"
                heading="Drop syllabus file here"
                subheading="DOCX (max 15 MB)"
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
              DOCX up to 15 MB. The AI maps content to the template structure.
            </p>
            <ImportSubmitButton
              hasFile={Boolean(file)}
              onImport={handleImport}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
