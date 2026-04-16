"use client";
import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import type { Easing } from "motion/react";

import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { ArrowLeft, ArrowRight, SquarePen } from "lucide-react";

import { Stepper } from "./components/Stepper";
import { DraftSummary } from "./components/DraftSummary";
import { AcademicStep } from "./components/AcademicStep";
import { CourseStep } from "./components/CourseStep";
import { SettingsStep } from "./components/SettingsStep";

import type { SemesterValue, AiFlags } from "./types";
import { COURSES } from "./data";
import { usePathname, useRouter } from "next/navigation";

// ─── Step slide direction ─────────────────────────────────────────────────────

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

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function Page() {
  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [year, setYear] = useState("24-25");
  const [semester, setSemester] = useState<SemesterValue>("1st Semester");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [template, setTemplate] = useState("Standard OBE Syllabus (2024)");
  const [aiEnabled, setAiEnabled] = useState(true);
  const [aiFlags, setAiFlags] = useState<AiFlags>({
    clo: true,
    matrix: true,
    refs: false,
  });
  const router = useRouter();
  const currentPath = usePathname();

  const selectedCourse = COURSES.find((c) => c.id === selectedCourseId);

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
      {/* Draft Summary sidebar — slides in from left */}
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

      {/* Main wizard content — slides in from right */}
      <motion.div
        className="flex flex-col flex-1 overflow-hidden"
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.35, ease: "easeOut", delay: 0.05 }}
      >
        {/* Top bar */}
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

        {/* Scrollable step body */}
        <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-8 py-6">
          <Stepper step={step} />

          {/* Step content with directional slide transitions */}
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
                />
              )}
            </motion.div>
          </AnimatePresence>

          <div className="h-4" />
        </div>

        {/* Sticky footer nav */}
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
            <Button onClick={handleNext}>
              <SquarePen data-icon="inline-start" className="size-4" />
              Start Drafting Syllabus
            </Button>
          )}
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
