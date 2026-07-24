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
import { staggerContainer } from "@/shared/lib/animations";
import { WizardStepCard } from "./wizard-step-card";
import { CourseCard } from "./course-card";
import { EmptyCourseSearch } from "./empty-course-search";
import { TemplatePicker } from "./template-picker";
import type { Course } from "@/modules/syllabus/types/wizard";
import type { Template } from "@/modules/templates/types/template";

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
      icon={<ClipboardList className="size-5" />}
      title="Select Course"
      description="Choose the syllabus template, then select the course you are creating a syllabus for."
      className="flex h-full min-h-0 flex-col border-border shadow-sm"
      contentClassName="flex min-h-0 flex-1 flex-col gap-4"
    >
      {/* Template */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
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
      >
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>
              <Search className="size-4" />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by course code or title..."
          />
        </InputGroup>
      </motion.div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 pb-1">
          {selectableCourses.length === 1 ? (
            <p className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-foreground">
              <span className="font-medium">1 course</span> available for this
              academic period. Select it below to continue.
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

          <Alert className="border-primary/25 bg-primary/8">
            <CircleAlert className="size-4 text-primary" />
            <AlertTitle>Tip</AlertTitle>
            <AlertDescription>
              Don&apos;t see your course? Check that you selected the correct
              template, or contact the Dean&apos;s office.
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
      className="grid gap-3 md:grid-cols-3"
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
