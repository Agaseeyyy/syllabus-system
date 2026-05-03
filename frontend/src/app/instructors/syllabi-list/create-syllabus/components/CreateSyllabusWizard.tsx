"use client";

import { useActionState, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import type { Easing } from "motion/react";

import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { ArrowLeft, ArrowRight, SquarePen } from "lucide-react";

import { Stepper } from "./Stepper";
import { DraftSummary } from "./DraftSummary";
import { AcademicStep } from "./AcademicStep";
import { CourseStep } from "./CourseStep";
import { SettingsStep } from "./SettingsStep";

import type { SemesterValue, AiFlags, Course } from "../types";
import { usePathname, useRouter } from "next/navigation";
import { GET_CURRENT_YEAR } from "@/lib/contants";
import { Template } from "@/app/instructors/(main)/template-library/type";
import { createSyllabusAction } from "../action";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { success } from "zod";
import { set } from "date-fns";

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
}: {
  courses: Course[];
  templates: Template[];
}) {
  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [year, setYear] = useState(GET_CURRENT_YEAR?.full || "");
  const [semester, setSemester] = useState<SemesterValue>("1st Semester");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [template, setTemplate] = useState(templates[0].id);
  const [aiEnabled, setAiEnabled] = useState(true);
  const [aiFlags, setAiFlags] = useState<AiFlags>({
    clo: true,
    matrix: true,
    refs: false,
  });
  const router = useRouter();
  const currentPath = usePathname();
  const [state, action, isPending] = useActionState(
    createSyllabusAction,
    undefined,
  );
  const selectedCourse = courses.find((c) => c.id === selectedCourseId);

  useActionFeedback({
    state: state,
    successMessage: "Successfully created syllabus",
    errorMessage: "Failed to create syllabus",
    onSuccess: () => {
      router.push(`/instructors/syllabi-list/${state?.syllabusId}`);
    },
  });

  const canNext =
    (step === 1 && !!year && !!semester) ||
    (step === 2 && !!selectedCourseId) ||
    step === 3;

  const nextLabel =
    step === 1 ? "Next: Course Selection" : "Next: Settings & AI";
  const backLabel = step === 1 ? "Cancel" : "Back";

  function handleBack() {
    if (step === 1) router.back();
    else {
      setDirection(-1);
      setStep((s) => s - 1);
    }
  }

  function handleNext() {
    const nextpath = currentPath.replace("/create-syllabus", "/draft-syllabus");
    if (step < 3) {
      setDirection(1);
      setStep((s) => s + 1);
    } else router.push(nextpath);
  }

  function handleGoToStep(s: number) {
    setDirection(s > step ? 1 : -1);
    setStep(s);
  }

  const stepVariants = getStepVariants(direction);

  return (
    <motion.div
      className="flex h-full overflow-hidden bg-background"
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
          aiEnabled={aiEnabled}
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

        <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-8 py-6">
          <Stepper step={step} />

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
            >
              {step === 1 && (
                <AcademicStep
                  year={year}
                  semester={semester}
                  onYearChange={setYear}
                  onSemesterChange={setSemester}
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
                <SettingsStep
                  aiEnabled={aiEnabled}
                  setAiEnabled={setAiEnabled}
                  template={template}
                  setTemplate={setTemplate}
                  aiFlags={aiFlags}
                  setAiFlags={setAiFlags}
                  templates={templates}
                />
              )}
            </motion.div>
          </AnimatePresence>

          <div className="h-4" />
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
            <form action={action}>
              <input type="hidden" name="academicYear" value={year} />
              <input type="hidden" name="semester" value={semester} />
              <input type="hidden" name="courseId" value={selectedCourseId} />
              <input type="hidden" name="templateId" value={template} />
              {/* Shared Syllabus schema requires yearLevel 1–4; wire a real control when the wizard collects it. */}
              <input type="hidden" name="yearLevel" value={1} />
              {/*<input type="hidden" name="aiEnabled" value={String(aiEnabled)} />*/}
              {/*<input
                type="hidden"
                name="aiFlags.clo"
                value={String(aiFlags.clo)}
              />
              <input
                type="hidden"
                name="aiFlags.matrix"
                value={String(aiFlags.matrix)}
              />*/}
              <input
                type="hidden"
                name="aiFlags.refs"
                value={String(aiFlags.refs)}
              />

              <Button type="submit" disabled={isPending}>
                <SquarePen data-icon="inline-start" className="size-4" />
                Start Drafting Syllabus
              </Button>
            </form>
          )}
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
