"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { Lock, Search, CircleAlert, ClipboardList } from "lucide-react";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SelectableCard } from "@/components/selectable-card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { COURSES } from "../data";
import { staggerContainer, cardItem } from "@/lib/animations";
import { WizardStepCard } from "./WizardStepCard";

// ─── Props ────────────────────────────────────────────────────────────────────

interface CourseStepProps {
  selectedCourseId: string;
  onSelectCourse: (id: string) => void;
}

// ─── CourseStep ───────────────────────────────────────────────────────────────

export function CourseStep({ selectedCourseId, onSelectCourse }: CourseStepProps) {
  const [query, setQuery] = React.useState("");

  const filtered = COURSES.filter(
    (c) =>
      c.title.toLowerCase().includes(query.toLowerCase()) ||
      c.code.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <WizardStepCard
      icon={<ClipboardList className="size-5" />}
      title="Select Course"
      description="Select the course you are creating a syllabus for. This list is populated based on your faculty load for the selected academic year."
      contentClassName="flex flex-col gap-4 pt-2"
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

        {/* Course grid with AnimatePresence for search filter changes */}
        <AnimatePresence mode="wait">
          <motion.div
            key={query}
            className="grid md:grid-cols-3 gap-3"
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
          >
            {filtered.map((c) => {
              const active = selectedCourseId === c.id;
              return (
                <motion.div
                  key={c.id}
                  variants={cardItem}
                  whileHover={!c.locked ? { scale: 1.02 } : {}}
                  whileTap={!c.locked ? { scale: 0.97 } : {}}
                  transition={{ duration: 0.15 }}
                >
                  <SelectableCard
                    active={active}
                    interactive={!c.locked}
                    title={
                      <>
                        <div className="mb-2 text-xs font-mono text-muted-foreground">
                          {c.code}
                        </div>
                        <div className="mb-2 text-base leading-snug font-bold text-foreground">
                          {c.title}
                        </div>
                      </>
                    }
                    description={c.units}
                    badge={
                      c.locked ? (
                        <Lock className="size-4 text-muted-foreground/60" />
                      ) : undefined
                    }
                    className={cn(
                      "text-left",
                      c.locked && "cursor-not-allowed opacity-50",
                    )}
                    onSelect={!c.locked ? () => onSelectCourse(c.id) : undefined}
                  />
                </motion.div>
              );
            })}

            {filtered.length === 0 && (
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
            )}
          </motion.div>
        </AnimatePresence>

        {/* Tip */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.25, ease: "easeOut" }}
        >
          <Alert className="border-primary/25 bg-primary/8">
            <CircleAlert className="size-4 text-primary" />
            <AlertTitle>Tip</AlertTitle>
            <AlertDescription>
              Don&apos;t see your course? Check that you selected the correct
              Academic Year in the previous step, or contact the Dean&apos;s
              office.
            </AlertDescription>
          </Alert>
        </motion.div>
    </WizardStepCard>
  );
}
