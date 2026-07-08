"use client";

import { motion } from "motion/react";
import { Check } from "lucide-react";

import { SelectableCard } from "@/shared/components/branding/selectable-card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import { SEMESTERS, YEARS } from "@/shared/config/constants";
import { staggerContainer, cardItem } from "@/shared/lib/animations";
import { cn } from "@/shared/lib/utils";
import type { Template } from "@/modules/templates/types/template";
import type { SemesterValue } from "@/modules/syllabus/types";

export function AcademicYearPicker({
  year,
  onYearChange,
}: {
  year: string;
  onYearChange: (value: string) => void;
}) {
  return (
    <div>
      <StepLabel index={1}>Select Academic Year</StepLabel>
      <motion.div
        className="grid gap-3 sm:grid-cols-3"
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
      >
        {YEARS.map((item) => {
          const selected = year === item.full;
          return (
            <motion.div key={item.id} variants={cardItem}>
              <SelectableCard
                active={selected}
                title={<span className="text-2xl font-bold">{item.id}</span>}
                description={
                  <span
                    className={cn(
                      "flex items-center gap-1 text-xs",
                      item.current
                        ? "font-medium text-chart-2"
                        : "text-muted-foreground",
                    )}
                  >
                    {item.current ? (
                      <span className="inline-block size-1.5 rounded-full bg-chart-2" />
                    ) : null}
                    {item.label}
                  </span>
                }
                badge={<CheckIndicator selected={selected} />}
                className={cn("text-left", !selected && "hover:bg-accent/30")}
                onSelect={() => onYearChange(item.full)}
              />
            </motion.div>
          );
        })}
      </motion.div>
    </div>
  );
}

export function SemesterPicker({
  semester,
  onSemesterChange,
}: {
  semester: SemesterValue;
  onSemesterChange: (value: SemesterValue) => void;
}) {
  return (
    <div>
      <StepLabel index={2}>Select Semester</StepLabel>
      <div className="grid gap-3 sm:grid-cols-3">
        {SEMESTERS.map((item) => (
          <SelectableCard
            key={item.value}
            active={semester === item.value}
            title={item.label}
            description={item.range}
            className="items-center p-5 text-center"
            onSelect={() => onSemesterChange(item.value)}
          />
        ))}
      </div>
    </div>
  );
}

export function YearLevelPicker({
  yearLevel,
  onYearLevelChange,
}: {
  yearLevel: number;
  onYearLevelChange: (value: number) => void;
}) {
  return (
    <div>
      <StepLabel index={3}>Select Year Level</StepLabel>
      <ToggleGroup
        type="single"
        value={String(yearLevel)}
        onValueChange={(value) => {
          if (value) onYearLevelChange(Number(value));
        }}
      >
        {[1, 2, 3, 4].map((level) => (
          <ToggleGroupItem key={level} value={String(level)} variant="outline">
            Year {level}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

export function TemplatePicker({
  template,
  templates,
  onTemplateChange,
}: {
  template: string;
  templates: Template[];
  onTemplateChange: (value: string) => void;
}) {
  return (
    <div>
      <StepLabel index={4}>Select Syllabus Template</StepLabel>
      <Select value={template} onValueChange={onTemplateChange}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Select a template" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {templates.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

function StepLabel({
  index,
  children,
}: {
  index: number;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center gap-2 text-sm font-medium">
      <span className="grid size-5 place-items-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">
        {index}
      </span>
      {children}
    </div>
  );
}

function CheckIndicator({ selected }: { selected: boolean }) {
  return (
    <div
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-full border-2",
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : "border-muted-foreground/40 bg-transparent",
      )}
    >
      {selected ? <Check className="size-3" strokeWidth={3} /> : null}
    </div>
  );
}
