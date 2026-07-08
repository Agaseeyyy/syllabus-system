"use client";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import type { Template } from "@/modules/templates/types/template";
import { StepLabel } from "./step-label";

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
