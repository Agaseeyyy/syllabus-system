"use client";

import { motion } from "motion/react";
import { Calendar, Sparkles } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import type { Template } from "@/modules/templates/types/template";
import type { SemesterValue } from "@/modules/syllabus/types/wizard";
import { WizardStepCard } from "./wizard-step-card";
import { SemesterPicker } from "./semester-picker";
import { TemplatePicker } from "./template-picker";

interface AcademicStepProps {
  semester: SemesterValue;
  template: string;
  templates: Template[];
  onSemesterChange: (v: SemesterValue) => void;
  onTemplateChange: (v: string) => void;
}

export function AcademicStep({
  semester,
  template,
  templates,
  onSemesterChange,
  onTemplateChange,
}: AcademicStepProps) {
  return (
    <WizardStepCard
      icon={<Calendar className="size-5" />}
      title="Define Academic Period"
      description="Set the academic context and syllabus template before choosing a course."
      className="flex h-full min-h-0 flex-col border-border shadow-sm"
      contentClassName="min-h-0 flex-1 p-0"
    >
      <ScrollArea className="h-full">
        <div className="flex flex-col gap-7 p-4 pt-2">
          <SemesterPicker
            semester={semester}
            onSemesterChange={onSemesterChange}
          />
          <TemplatePicker
            template={template}
            templates={templates}
            onTemplateChange={onTemplateChange}
          />
          <ContextHint />
        </div>
      </ScrollArea>
    </WizardStepCard>
  );
}

function ContextHint() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.3, duration: 0.25, ease: "easeOut" }}
    >
      <Alert className="border-primary/25 bg-primary/8">
        <Sparkles className="size-4 text-primary" />
        <AlertTitle>Context Awareness</AlertTitle>
        <AlertDescription>
          Academic context and template choice shape the generated draft and the
          fields available in the editor.
        </AlertDescription>
      </Alert>
    </motion.div>
  );
}
