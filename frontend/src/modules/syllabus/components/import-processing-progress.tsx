import { Loader2 } from "lucide-react";

import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";
import type { ImportProgress, ImportTiming } from "@/modules/syllabus/types/import";
import { estimateImportEta } from "@/modules/syllabus/utils/import-eta";

export function ImportProcessingProgress({
  progress,
  timing,
}: {
  progress: ImportProgress;
  timing?: ImportTiming | null;
}) {
  // Upload is the only client-observed phase. Show it as indeterminate rather
  // than assigning a fake percentage before the backend job exists.
  if (progress.steps.length === 1) {
    return (
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-5 shadow-xs">
        <div className="flex items-start gap-3">
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" aria-hidden />
          <div className="min-w-0 space-y-1">
            <h4 className="text-sm font-semibold tracking-tight text-foreground">
              {progress.current ?? "Uploading document"}
            </h4>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {progress.detail ?? "Transferring the file to the server."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const activeStep = progress.current
    ? Math.max(0, progress.steps.indexOf(progress.current))
    : Math.max(0, progress.steps.length - 1);
  const eta = estimateImportEta({ progress, timing });

  return (
    <div className="py-3 space-y-4">
      <ProcessingStepProgress
        title="Importing and Analyzing Syllabus"
        subtitle="SAM reports each stage as the backend reaches it."
        steps={progress.steps.map((label) => ({
          label,
          ...(label === progress.current && progress.detail
            ? { description: progress.detail }
            : {}),
        }))}
        activeStep={activeStep}
        showElapsed={false}
        etaLabel={eta.label}
        className="border-primary/20 bg-primary/5 shadow-xs"
      />
      <p className="text-center text-xs text-muted-foreground">
        Keep this dialog open. The system will open the syllabus editor when ready.
      </p>
    </div>
  );
}
