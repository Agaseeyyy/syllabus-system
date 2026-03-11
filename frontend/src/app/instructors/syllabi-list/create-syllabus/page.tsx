"use client";
import { useState } from "react";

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

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function Page() {
  const [step, setStep] = useState(1);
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
    else setStep((s) => s - 1);
  }

  function handleNext() {
    const nextpath = currentPath.replace("/create-syllabus", "/draft-syllabus");
    if (step < 3) setStep((s) => s + 1);
    else router.push(nextpath);
  }

  return (
    <div className="flex h-full overflow-hidden bg-background">
      {/* Draft Summary sidebar panel */}
      <DraftSummary
        step={step}
        year={year}
        semester={semester}
        selectedCourse={selectedCourse}
        aiEnabled={aiEnabled}
        onGoToStep={setStep}
      />

      {/* Main wizard content */}
      <div className="flex flex-col flex-1 overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between px-8 py-5 border-b border-border shrink-0">
          <button
            onClick={handleBack}
            className="flex items-center gap-2 text-xl font-bold text-foreground hover:text-primary transition-colors"
          >
            <ArrowLeft className="size-5" />
            Create New Syllabus
          </button>
          <StatusBadge status="Draft" shape="pill" />
        </div>

        {/* Scrollable step body */}
        <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
          <Stepper step={step} />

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

          <div className="h-4" />
        </div>

        {/* Sticky footer nav */}
        <div className="shrink-0 border-t border-border px-8 py-4 flex items-center justify-between bg-background">
          <Button variant="outline" onClick={handleBack}>
            {step > 1 && <ArrowLeft className="size-4" />}
            {backLabel}
          </Button>

          {step < 3 ? (
            <Button disabled={!canNext} onClick={handleNext}>
              {nextLabel}
              <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button onClick={handleNext}>
              <SquarePen className="size-4" />
              Start Drafting Syllabus
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
