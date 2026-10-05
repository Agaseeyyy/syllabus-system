"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogIn, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { createAssignmentRequest } from "@/modules/courses/actions/create-assignment-request.action";
import type { AdminCourse } from "@/modules/courses/types/curriculum";
import { getOrdinalSuffix } from "@/shared/utils/utils";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Label } from "@/shared/components/ui/label";

type JoinCourseDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The course the caller wants to join; only its placements are relevant. */
  course: AdminCourse;
  /** The caller's user id, sent as the sole target so the kind is SELF_JOIN. */
  me: string;
};

/** Names the join request would be sent to, for the confirm copy. */
function approverNames(entry: AdminCourse["curriculum"][number]): string {
  const names = (entry.instructors ?? []).map((i) => i.name).filter(Boolean);
  if (names.length === 0) return "";
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/**
 * The self-join confirm. A single call to the request endpoint covers both
 * outcomes: an unclaimed placement seats the caller immediately, an occupied one
 * opens a request the current roster approves. The copy distinguishes them so the
 * teacher knows whether they're in or waiting, without a second round-trip.
 */
export function JoinCourseDialog({
  open,
  onOpenChange,
  course,
  me,
}: JoinCourseDialogProps) {
  const router = useRouter();
  const placements = course.curriculum;
  const [curriculumId, setCurriculumId] = useState(placements[0]?.curriculumId ?? "");
  const [isPending, startTransition] = useTransition();

  // Re-point the selection when the dialog reopens for a different course —
  // React's "adjust state during render" pattern, no effect needed.
  const [prevCourse, setPrevCourse] = useState(course);
  if (prevCourse !== course) {
    setPrevCourse(course);
    setCurriculumId(placements[0]?.curriculumId ?? "");
  }

  const selected = useMemo(
    () => placements.find((p) => p.curriculumId === curriculumId) ?? placements[0],
    [placements, curriculumId],
  );

  const isEmpty = (selected?.instructors?.length ?? 0) === 0;

  const handleJoin = () => {
    if (!selected) return;
    startTransition(async () => {
      const result = await createAssignmentRequest({
        courseId: course.id,
        curriculumId: selected.curriculumId,
        targetUserIds: [me],
      });

      if (result.success) {
        const courseLabel = `${course.courseCode}${course.title ? ` (${course.title})` : ""}`;
        toast.success(
          isEmpty
            ? `You joined ${courseLabel}.`
            : `Request to join sent — ${approverNames(selected) || "the assigned instructors"} will approve.`,
        );
        onOpenChange(false);
        router.refresh();
      } else if ("errors" in result && result.errors) {
        toast.error(result.errors);
      } else {
        toast.error("Failed to send the join request.");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-(--width-dialog-flush) sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center">
            <LogIn className="size-4 text-primary shrink-0 mr-2" />
            <span className="truncate">
              Join{" "}
              <span className="font-mono font-semibold whitespace-nowrap">
                {course.courseCode}
              </span>
            </span>
          </DialogTitle>
          <DialogDescription>
            {course.title} — {course.units}{" "}
            {course.units === 1 ? "unit" : "units"}
          </DialogDescription>
        </DialogHeader>

        {placements.length > 1 && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="join-curriculum-select">Placement</Label>
            <Select value={curriculumId} onValueChange={setCurriculumId}>
              <SelectTrigger id="join-curriculum-select" className="w-full">
                <SelectValue placeholder="Select placement" />
              </SelectTrigger>
              <SelectContent>
                {placements.map((entry) => (
                  <SelectItem key={entry.id} value={entry.curriculumId}>
                    {entry.curriculum?.name ?? entry.curriculumId} ·{" "}
                    {entry.yearLevel
                      .map((lvl) => `${lvl}${getOrdinalSuffix(lvl)} Year`)
                      .join("/")}{" "}
                    · {entry.semester}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <p className="text-sm text-muted-foreground">
          {isEmpty
            ? "No instructor is assigned to this placement yet, so you'll be added directly."
            : `You'll send a request to join. ${approverNames(selected!) || "The current instructors"} approve or reject it.`}
        </p>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={isPending || !selected}
            onClick={handleJoin}
          >
            {isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <LogIn className="size-3.5" />
            )}
            {isEmpty ? "Join course" : "Request to join"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
