"use client";

import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";

export function ImportProcessingProgress() {
  return (
    <div className="py-3 space-y-4">
      <ProcessingStepProgress
        title="Importing and Analyzing Syllabus"
        subtitle="SAM extracts document content and maps it to the selected template."
        steps={[
          {
            label: "Uploading document",
            description: "Transferring file to server",
          },
          {
            label: "Extracting sections and tables",
            description: "Parsing paragraphs and table data",
          },
          {
            label: "Mapping content to template",
            description: "Matching syllabus content to template variables and loops",
          },
          {
            label: "Synchronizing course details",
            description: "Applying academic year, semester, and course data",
          },
          {
            label: "Creating draft syllabus",
            description: "Preparing syllabus editor workspace",
          },
        ]}
        stepIntervals={[2500, 4500, 7500, 9000]}
        className="border-primary/20 bg-primary/5 shadow-xs"
      />
      <p className="text-center text-xs text-muted-foreground">
        Keep this dialog open. The system will open the syllabus editor when ready.
      </p>
    </div>
  );
}
