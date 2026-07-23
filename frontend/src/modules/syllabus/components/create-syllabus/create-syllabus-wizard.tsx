"use client";

import { useActionState, useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import type { Easing } from "motion/react";

import { Button } from "@/shared/components/ui/button";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { Stepper } from "./stepper";
import { DraftSummary } from "./draft-summary";
import { AcademicStep } from "./academic-step";
import { CourseStep } from "./course-step";
import { ProgramOutcomesStep } from "./program-outcomes-step";
import { CreateSyllabusSubmitForm } from "./create-syllabus-submit-form";
import { DraftCreationLoadingOverlay } from "./draft-creation-loading";

import type { SemesterValue, Course } from "@/modules/syllabus/types/wizard";
import { useRouter } from "next/navigation";
import { GET_CURRENT_YEAR } from "@/modules/syllabus/lib/constants";
import { Template } from "@/modules/templates/types/template";
import { createSyllabusAction } from "@/modules/syllabus/actions/create-syllabus.action";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { PROGRAM_OUTCOMES } from "@/shared/lib/program-outcomes";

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
}: {
  courses: Course[];
  templates: Template[];
  curriculumId?: string;
}) {
  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [year, setYear] = useState(GET_CURRENT_YEAR?.full || "");
  const [semester, setSemester] = useState<SemesterValue>("1st Semester");
  const [yearLevel, setYearLevel] = useState(1);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedOutcomeIds, setSelectedOutcomeIds] = useState<string[]>([]);
  const [template, setTemplate] = useState(templates[0]?.id ?? "");
  const router = useRouter();
  const [state, action, isPending] = useActionState(
    createSyllabusAction,
    undefined,
  );
  const selectedCourse = courses.find((c) => c.id === selectedCourseId);
  const selectedProgramOutcomes = PROGRAM_OUTCOMES.filter((outcome) =>
    selectedOutcomeIds.includes(outcome.id),
  );

  useActionFeedback({
    state: state,
    successMessage: "Successfully created syllabus",
    errorMessage: "Failed to create syllabus",
    onSuccess: () => {
      router.push(`/instructors/syllabi-list/${state?.syllabusId}`);
    },
  });

  useEffect(() => {
    if (step !== 2) return;
    const unlocked = courses.filter((course) => !course.locked);
    if (unlocked.length !== 1) return;
    setSelectedCourseId((current) => current || unlocked[0].id);
  }, [step, courses]);

  const canNext =
    (step === 1 && !!year && !!semester && !!yearLevel && !!template) ||
    (step === 2 && !!selectedCourseId) ||
    (step === 3 && selectedOutcomeIds.length > 0);

  const nextLabel =
    step === 1 ? "Next: Course Selection" : "Next: Program Outcomes";
  const backLabel = step === 1 ? "Cancel" : "Back";

  function handleBack() {
    if (step === 1) router.back();
    else {
      setDirection(-1);
      setStep((s) => s - 1);
    }
  }

  function handleNext() {
    if (step < 3) {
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
      <motion.div
        initial={{ x: -40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
      >
        <DraftSummary
          step={step}
          year={year}
          semester={semester}
          selectedCourse={selectedCourse}
          selectedOutcomeCount={selectedOutcomeIds.length}
          onGoToStep={handleGoToStep}
        />
      </motion.div>

      <motion.div
        className="flex flex-col flex-1 overflow-hidden"
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.35, ease: "easeOut", delay: 0.05 }}
      >
        <div className="flex items-center justify-between px-8 py-5 border-b border-border shrink-0">
          <Button
            variant="ghost"
            onClick={handleBack}
            className="px-0 text-xl font-bold text-foreground hover:text-primary"
          >
            <ArrowLeft data-icon="inline-start" className="size-5" />
            Create New Syllabus
          </Button>
          <StatusBadge status="Draft" shape="pill" />
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-6 px-8 py-6">
          <Stepper step={step} />

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="min-h-0 flex-1"
            >
              {step === 1 && (
                <AcademicStep
                  year={year}
                  semester={semester}
                  yearLevel={yearLevel}
                  template={template}
                  templates={templates}
                  onYearChange={setYear}
                  onSemesterChange={setSemester}
                  onYearLevelChange={setYearLevel}
                  onTemplateChange={setTemplate}
                />
              )}
              {step === 2 && (
                <CourseStep
                  selectedCourseId={selectedCourseId}
                  onSelectCourse={setSelectedCourseId}
                  courses={courses}
                />
              )}
              {step === 3 && (
                <ProgramOutcomesStep
                  selectedOutcomeIds={selectedOutcomeIds}
                  onSelectedOutcomeIdsChange={setSelectedOutcomeIds}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <motion.div
          className="shrink-0 border-t border-border px-8 py-4 flex items-center justify-between bg-background"
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.15, ease: "easeOut" }}
        >
          <Button variant="outline" onClick={handleBack}>
            {step > 1 && (
              <ArrowLeft data-icon="inline-start" className="size-4" />
            )}
            {backLabel}
          </Button>

          {step < 3 ? (
            <Button disabled={!canNext} onClick={handleNext}>
              {nextLabel}
              <ArrowRight data-icon="inline-end" className="size-4" />
            </Button>
          ) : (
            <CreateSyllabusSubmitForm
              action={action}
              year={year}
              semester={semester}
              courseId={selectedCourseId}
              templateId={template}
              yearLevel={yearLevel}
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
