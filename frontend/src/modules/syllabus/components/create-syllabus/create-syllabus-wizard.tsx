"use client";

import { useActionState, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import type { Easing } from "motion/react";

import { Button } from "@/shared/components/ui/button";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { Stepper } from "./stepper";
import { DraftSummary } from "./draft-summary";
import { CourseStep } from "./course-step";
import { ProgramOutcomesStep } from "./program-outcomes-step";
import { CreateSyllabusSubmitForm } from "./create-syllabus-submit-form";
import { DraftCreationLoadingOverlay } from "./draft-creation-loading";
import { ImportSyllabusDialog } from "@/modules/syllabus/components/import-syllabus-dialog";
import { ReviseFromRepositoryDialog } from "@/modules/syllabus/components/revise-from-repository-dialog";

import type { Course } from "@/modules/syllabus/types/wizard";
import { useRouter } from "next/navigation";
import { Template } from "@/shared/types/template";
import { createSyllabus } from "@/modules/syllabus/actions/create-syllabus.action";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";

function getStepVariants(direction: 1 | -1) {
  const easeOut: Easing = "easeOut";
  const easeIn: Easing = "easeIn";
  return {
    hidden: { opacity: 0, x: direction * 40 },
    visible: {
      opacity: 1,
      x: 0,
      transition: { duration: 0.28, ease: easeOut },
    },
    exit: {
      opacity: 0,
      x: direction * -40,
      transition: { duration: 0.18, ease: easeIn },
    },
  };
}

export function CreateSyllabusWizard({
  courses,
  templates,
  curriculumId,
  templateId,
}: {
  courses: Course[];
  templates: Template[];
  curriculumId?: string;
  templateId?: string;
}) {
  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedOutcomeIds, setSelectedOutcomeIds] = useState<string[]>([]);
  const [template, setTemplate] = useState(
    () => (templateId && templates.some((t) => t.id === templateId) ? templateId : ""),
  );
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();
  const [state, action, isPending] = useActionState(
    createSyllabus,
    undefined,
  );
  const selectedCourse = courses.find((c) => c.id === selectedCourseId);
  const selectedTemplate = templates.find((t) => t.id === template);
  const availableOutcomes = selectedTemplate?.programOutcomes ?? [];
  const selectedProgramOutcomes = availableOutcomes
    .filter((outcome) => selectedOutcomeIds.includes(outcome.id))
    .map((outcome) => ({
      // Keep the template's PO id. Renumbering by selection order makes the
      // backend resolve a different row for each selected PO.
      id: outcome.id,
      text: outcome.text.replace(/^PO\s*\d+\s*:\s*/i, "").trim(),
    }));
  const sortedTemplates = [...templates].sort((a, b) => {
    if (a.status === "active" && b.status !== "active") return -1;
    if (b.status === "active" && a.status !== "active") return 1;
    return a.name.localeCompare(b.name);
  });

  function handleTemplateChange(templateId: string) {
    setTemplate(templateId);
    setSelectedOutcomeIds([]);
  }

  useActionFeedback({
    state: state,
    successMessage: "Created syllabus draft.",
    errorMessage: "Could not create syllabus draft. Try again.",
    onSuccess: () => {
      if (!state?.syllabusId) return;
      router.push(detailHref(state.syllabusId, { edit: true }));
    },
  });

  const duplicate = state && !state.success && "duplicate" in state ? state.duplicate : null;

  const unlockedCourses = courses.filter((course) => !course.locked);
  if (step === 1 && unlockedCourses.length === 1 && !selectedCourseId) {
    setSelectedCourseId(unlockedCourses[0].id);
  }

  const canNext =
    (step === 1 && !!template && !!selectedCourseId) ||
    (step === 2 && selectedOutcomeIds.length > 0);

  const nextLabel = "Next: Program Outcomes";
  const backLabel = step === 1 ? "Cancel" : "Back";

  function handleBack() {
    if (step === 1) router.back();
    else {
      setDirection(-1);
      setStep((s) => s - 1);
    }
  }

  function handleNext() {
    if (step < 2) {
      setDirection(1);
      setStep((s) => s + 1);
    }
  }

  function handleGoToStep(s: number) {
    setDirection(s > step ? 1 : -1);
    setStep(s);
  }

  const stepVariants = getStepVariants(direction);

  return (
    <motion.div
      className="flex h-screen overflow-hidden bg-background"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      <h1 className="sr-only">Create Syllabus</h1>
      <motion.div
        initial={{ x: -40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="hidden md:flex shrink-0"
      >
        <DraftSummary
          step={step}
          selectedCourse={selectedCourse}
          selectedOutcomeCount={selectedOutcomeIds.length}
          onGoToStep={handleGoToStep}
        />
      </motion.div>

      <motion.div
        className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden"
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.35, ease: "easeOut", delay: 0.05 }}
      >
        <div className="flex items-center justify-between px-4 sm:px-8 py-2.5 sm:py-3 border-b border-border shrink-0 bg-background gap-3">
          <Button
            variant="ghost"
            onClick={handleBack}
            className="px-0 text-base sm:text-lg font-bold text-foreground hover:text-primary gap-2 shrink-0"
          >
            <ArrowLeft data-icon="inline-start" className="size-4 sm:size-5" />
            Create Syllabus
          </Button>

          <div className="flex items-center gap-2 shrink-0">
            <ImportSyllabusDialog
              triggerLabel="Import from File"
              variant="secondary"
              templateId={template || undefined}
            />
            <ReviseFromRepositoryDialog
              triggerLabel="Revise from Repository"
              variant="outline"
              courseId={selectedCourseId ?? undefined}
              curriculumId={(curriculumId ?? selectedCourse?.curriculumId) ?? undefined}
            />
            <StatusBadge status="Draft" shape="pill" />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 sm:gap-4 px-4 sm:px-8 py-3 sm:py-4 overflow-hidden">
          <Stepper step={step} />

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              {step === 1 && (
                <CourseStep
                  selectedCourseId={selectedCourseId}
                  onSelectCourse={setSelectedCourseId}
                  courses={courses}
                  template={template}
                  templates={sortedTemplates}
                  onTemplateChange={handleTemplateChange}
                />
              )}
              {step === 2 && (
                <ProgramOutcomesStep
                  availableOutcomes={availableOutcomes}
                  selectedOutcomeIds={selectedOutcomeIds}
                  onSelectedOutcomeIdsChange={setSelectedOutcomeIds}
                />
              )}
            </motion.div>
          </AnimatePresence>

          {duplicate && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              role="alert"
              className="shrink-0 rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2"
            >
              <span className="text-destructive font-medium">
                {duplicate.message ||
                  "A syllabus already exists for this course, curriculum, and academic year."}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-7 shrink-0"
                onClick={() =>
                  router.push(
                    detailHref(duplicate.existingSyllabusId, { edit: true }),
                  )
                }
              >
                Open existing syllabus
                <ArrowRight data-icon="inline-end" className="size-3.5" />
              </Button>
            </motion.div>
          )}
        </div>

        <motion.div
          className="shrink-0 border-t border-border px-4 sm:px-8 py-3 sm:py-4 flex items-center justify-between bg-background"
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.15, ease: "easeOut" }}
        >
          <Button variant="outline" onClick={handleBack} className="text-xs sm:text-sm">
            {step > 1 && (
              <ArrowLeft data-icon="inline-start" className="size-3.5 sm:size-4" />
            )}
            {backLabel}
          </Button>

          {step < 2 ? (
            !canNext ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <Button disabled className="gap-1.5 opacity-60 text-xs sm:text-sm">
                      {nextLabel}
                      <ArrowRight data-icon="inline-end" className="size-3.5 sm:size-4" />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6}>
                  {!selectedCourseId && !template
                    ? "Select a course and a template to continue."
                    : !selectedCourseId
                      ? "Select a course to continue."
                      : "Select a template to continue."}
                </TooltipContent>
              </Tooltip>
            ) : (
              <Button onClick={handleNext} className="gap-1.5 text-xs sm:text-sm">
                {nextLabel}
                <ArrowRight data-icon="inline-end" className="size-3.5 sm:size-4" />
              </Button>
            )
          ) : (
            <CreateSyllabusSubmitForm
              action={action}
              courseId={selectedCourseId}
              templateId={template}
              curriculumId={curriculumId ?? selectedCourse?.curriculumId ?? ""}
              selectedProgramOutcomes={selectedProgramOutcomes}
              disabled={isPending || !canNext}
            />
          )}
        </motion.div>
      </motion.div>

      <DraftCreationLoadingOverlay open={isPending} />
    </motion.div>
  );
}
