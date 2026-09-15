"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { CircleAlert, ClipboardList, Search } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import { staggerContainer } from "@/shared/utils/animations";
import { WizardStepCard } from "./wizard-step-card";
import { CourseCard } from "./course-card";
import { EmptyCourseSearch } from "./empty-course-search";
import { TemplatePicker } from "./template-picker";
import type { Course } from "@/modules/syllabus/types/wizard";
import type { Template } from "@/shared/types/template";

// ─── Props ────────────────────────────────────────────────────────────────────

interface CourseStepProps {
  selectedCourseId: string;
  onSelectCourse: (id: string) => void;
  courses: Course[];
  template: string;
  templates: Template[];
  onTemplateChange: (v: string) => void;
}

// ─── CourseStep ───────────────────────────────────────────────────────────────

export function CourseStep({
  selectedCourseId,
  onSelectCourse,
  courses,
  template,
  templates,
  onTemplateChange,
}: CourseStepProps) {
  const [query, setQuery] = React.useState("");

  const selectableCourses = React.useMemo(
    () => courses.filter((c) => !c.locked),
    [courses],
  );

  const filtered = courses.filter(
    (c) =>
      c.title.toLowerCase().includes(query.toLowerCase()) ||
      c.code.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <WizardStepCard
      icon={<ClipboardList className="size-4 sm:size-5" />}
      title="Select Course"
      description="Select the syllabus template. Then select the course for this syllabus."
      className="flex h-full min-h-0 flex-col border-border"
      contentClassName="flex min-h-0 flex-1 flex-col gap-3 sm:gap-4"
    >
      {/* Template */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="shrink-0"
      >
        <TemplatePicker
          template={template}
          templates={templates}
          onTemplateChange={onTemplateChange}
        />
      </motion.div>

      {/* Search */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut", delay: 0.05 }}
        className="shrink-0"
      >
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>
              <Search className="size-3.5 sm:size-4" />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search course code or title…"
            className="text-xs sm:text-sm h-9 sm:h-10"
          />
        </InputGroup>
      </motion.div>

      <ScrollArea className="min-h-[160px] sm:min-h-0 flex-1">
        <div className="flex flex-col gap-3 sm:gap-4 pb-2 pr-2">
          {selectableCourses.length === 1 ? (
            <p className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs sm:text-sm text-foreground">
              <span className="font-medium">1 course</span> available for this
              academic period. Select the course below to continue.
            </p>
          ) : null}
          <AnimatePresence mode="wait">
            <CourseGrid
              query={query}
              courses={filtered}
              selectedCourseId={selectedCourseId}
              onSelectCourse={onSelectCourse}
            />
          </AnimatePresence>

          <Alert className="border-primary/25 bg-primary/8 py-2.5 sm:py-3">
            <CircleAlert className="size-4 text-primary shrink-0" />
            <AlertTitle className="text-xs sm:text-sm font-semibold">Note</AlertTitle>
            <AlertDescription className="text-xs text-muted-foreground">
              If your course is not listed, verify the selected template or
              contact the office of the Dean.
            </AlertDescription>
          </Alert>
        </div>
      </ScrollArea>
    </WizardStepCard>
  );
}

function CourseGrid({
  query,
  courses,
  selectedCourseId,
  onSelectCourse,
}: {
  query: string;
  courses: Course[];
  selectedCourseId: string;
  onSelectCourse: (id: string) => void;
}) {
  return (
    <motion.div
      key={query}
      className="grid gap-2.5 sm:gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      {courses.map((course) => (
        <CourseCard
          key={course.id}
          course={course}
          active={selectedCourseId === course.id}
          onSelectCourse={onSelectCourse}
        />
      ))}

      {courses.length === 0 ? <EmptyCourseSearch /> : null}
    </motion.div>
  );
}
