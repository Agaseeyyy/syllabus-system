"use client";

import type React from "react";
import { useMemo, useState } from "react";
import { GitCompareIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTopLoader } from "nextjs-toploader";

import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { cn } from "@/shared/utils/utils";

export type CompareCandidate = {
  id: string;
  courseCode?: string;
  title?: string;
  academicYear?: string;
  semester?: string;
};

type RepositoryCompareDialogProps = {
  basePrefix: string;
  currentId: string;
  currentCourseCode?: string;
  candidates: CompareCandidate[];
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function RepositoryCompareDialog({
  basePrefix,
  currentId,
  currentCourseCode,
  candidates,
  trigger,
  open,
  onOpenChange,
}: RepositoryCompareDialogProps) {
  const router = useRouter();
  const loader = useTopLoader();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const comparable = useMemo(() => {
    const otherCandidates = candidates.filter((item) => item.id !== currentId);
    const sameCourse = otherCandidates.filter(
      (item) => item.courseCode === currentCourseCode,
    );

    return sameCourse.length > 0 ? sameCourse : otherCandidates;
  }, [candidates, currentCourseCode, currentId]);

  function handleCompare() {
    if (!selectedId) return;

    loader.start();
    router.push(`${basePrefix}/${currentId}/?compare=${selectedId}`);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setSelectedId(null);
        onOpenChange?.(nextOpen);
      }}
    >
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent className="max-w-2xl!">
        <DialogHeader>
          <DialogTitle>Compare syllabus</DialogTitle>
          <DialogDescription>
            Choose another repository record to compare side by side.
          </DialogDescription>
        </DialogHeader>

        {comparable.length > 0 ? (
          <ScrollArea className="h-[60vh] pr-3">
            <div className="grid gap-3 sm:grid-cols-2">
              {comparable.map((item) => {
                const selected = selectedId === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={cn(
                      "rounded-lg border bg-card p-4 text-left transition-colors hover:border-primary/40 hover:bg-muted/50",
                      selected &&
                        "border-primary bg-primary/5 ring-1 ring-primary",
                    )}
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <GitCompareIcon className="size-4 text-muted-foreground" />
                      {item.courseCode ?? "Syllabus"}
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                      {item.title ?? "Untitled syllabus"}
                    </p>
                    <p className="mt-3 text-xs text-muted-foreground">
                      {item.academicYear ?? "No academic year"} ·{" "}
                      {item.semester ?? "No semester"}
                    </p>
                  </button>
                );
              })}
            </div>
          </ScrollArea>
        ) : (
          <Empty className="border border-dashed border-border py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GitCompareIcon className="size-4" />
              </EmptyMedia>
              <EmptyTitle>No comparable records found</EmptyTitle>
              <EmptyDescription>
                Add another archived syllabus record before comparing this PDF.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}

        <DialogFooter>
          {!selectedId ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button type="button" disabled className="opacity-60">
                    Continue
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={6}>
                Select a syllabus record to compare
              </TooltipContent>
            </Tooltip>
          ) : (
            <Button type="button" onClick={handleCompare}>
              Continue
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
