"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { Lock, Search, CircleAlert, ClipboardList, Check } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { SelectableCard } from "@/shared/components/branding/selectable-card";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import { staggerContainer, cardItem } from "@/shared/lib/animations";
import { WizardStepCard } from "./wizard-step-card";
import { Course } from "@/modules/syllabus/types";

// ─── Props ────────────────────────────────────────────────────────────────────

interface CourseStepProps {
  selectedCourseId: string;
  onSelectCourse: (id: string) => void;
  courses: Course[];
}

// ─── CourseStep ───────────────────────────────────────────────────────────────

export function CourseStep({
  selectedCourseId,
  onSelectCourse,
  courses,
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
      description="Select the course you are creating a syllabus for. This list is populated based on your faculty load for the selected academic year."
      className="flex h-full min-h-0 flex-col border-border shadow-sm"
      contentClassName="flex min-h-0 flex-1 flex-col gap-4"
    >
      {/* Search */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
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
              Academic Year in the previous step, or contact the Dean&apos;s
              office.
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

function CourseCard({
  course,
  active,
  onSelectCourse,
}: {
  course: Course;
  active: boolean;
  onSelectCourse: (id: string) => void;
}) {
  return (
    <motion.div key={course.id} variants={cardItem}>
      <SelectableCard
        active={active}
        interactive={!course.locked}
        title={
          <>
            <span className="mb-2 text-xs font-mono text-muted-foreground block">
              {course.code + ""}
            </span>
            <span className="mb-2 text-base font-bold leading-snug text-foreground">
              {course.title}
            </span>
          </>
        }
        description={`${course.units} • ${course.classes}`}
        badge={
          course.locked ? (
            <Lock className="size-4 text-muted-foreground/60" />
          ) : active ? (
            <span className="flex items-center gap-1 text-xs font-semibold text-primary">
              <Check className="size-4 shrink-0" aria-hidden />
              Selected
            </span>
          ) : undefined
        }
        className={cn(
          "text-left",
          course.locked && "cursor-not-allowed opacity-50",
        )}
        onSelect={!course.locked ? () => onSelectCourse(course.id) : undefined}
      />
    </motion.div>
  );
}

function EmptyCourseSearch() {
  return (
    <motion.div
      key="empty"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="col-span-3"
    >
      <Empty className="border border-dashed border-border py-10">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Search className="size-4" />
          </EmptyMedia>
          <EmptyTitle>No courses match your search</EmptyTitle>
          <EmptyDescription>
            Try a different course code or course title.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </motion.div>
  );
}
