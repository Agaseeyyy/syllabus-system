import { ClipboardList } from "lucide-react";

import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { StepDivider } from "@/modules/syllabus/components/create-syllabus/step-divider";
import { StepLabel } from "@/modules/syllabus/components/create-syllabus/step-label";
import { SummaryStepCard } from "@/modules/syllabus/components/create-syllabus/summary-step-card";
import { WizardStepCard } from "@/modules/syllabus/components/create-syllabus/wizard-step-card";

// Mirrors CreateSyllabusWizard's full-height frame: the sticky draft-summary
// rail, the wizard chrome (top bar, stepper, step card, footer) and the step-1
// course-picker content. Shared presentational step components are reused so
// spacing matches the real wizard from first paint.
export default function CreateSyllabusLoading() {
  return (
    <PhantomSkeleton>
      <div className="flex h-screen overflow-hidden bg-background">
        <h1 className="sr-only">Create Syllabus</h1>

        <div className="hidden shrink-0 md:flex">
          <div className="sticky top-0 hidden h-svh w-72! flex-col bg-sidebar text-sidebar-foreground md:flex">
            <div className="flex flex-col gap-2 p-2">
              <h2 className="text-xl font-bold text-foreground">Draft Summary</h2>
            </div>
            <div className="no-scrollbar flex min-h-0 flex-1 flex-col gap-0 overflow-auto">
              <StepDivider active />
              <SummaryStepCard
                state="active"
                heading={
                  <span className="text-xs font-bold uppercase tracking-wider text-primary">
                    Step 1: Course
                  </span>
                }
              >
                <p className="text-sm text-muted-foreground">No course selected.</p>
              </SummaryStepCard>
              <StepDivider active={false} />
              <SummaryStepCard
                state="pending"
                heading={
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Step 2: Outcomes
                  </span>
                }
              >
                <p className="text-sm text-muted-foreground">No outcomes selected.</p>
              </SummaryStepCard>
            </div>
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 py-2.5 sm:px-8 sm:py-3">
            <Skeleton className="h-8 w-36 shrink-0" />
            <div className="flex shrink-0 items-center gap-2">
              <Skeleton className="h-8 w-28" />
              <Skeleton className="h-8 w-40" />
              <Skeleton className="h-5 w-14" />
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 py-3 sm:gap-4 sm:px-8 sm:py-4">
            <div className="mb-3 flex shrink-0 items-start justify-center gap-0 sm:mb-5">
              <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                <Skeleton className="size-8 sm:size-10" />
                <Skeleton className="h-3 w-24" />
              </div>
              <div className="mt-4 h-0.5 w-10 bg-border sm:mt-5 sm:w-16 md:w-20" />
              <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                <Skeleton className="size-8 sm:size-10" />
                <Skeleton className="h-3 w-28" />
              </div>
            </div>

            <WizardStepCard
              icon={<ClipboardList className="size-4 sm:size-5" />}
              title="Select Course"
              description="Select the syllabus template. Then select the course for this syllabus."
              className="flex h-full min-h-0 flex-col"
              contentClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="shrink-0">
                  <StepLabel index={1}>Select Syllabus Template</StepLabel>
                  <Skeleton className="h-8 w-full" />
                </div>
                <Skeleton className="mt-3 h-9 w-full shrink-0 sm:mt-4 sm:h-10" />
                <div className="mt-3 grid min-h-0 flex-1 grid-cols-1 gap-2.5 overflow-hidden pr-2 sm:mt-4 sm:grid-cols-2 sm:gap-3 xl:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} className="h-24" />
                  ))}
                </div>
              </div>
            </WizardStepCard>
          </div>

          <div className="flex shrink-0 items-center justify-between border-t border-border bg-background px-4 py-3 sm:px-8 sm:py-4">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-44" />
          </div>
        </div>
      </div>
    </PhantomSkeleton>
  );
}
