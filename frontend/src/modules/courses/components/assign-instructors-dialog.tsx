"use client";

import { useActionState, useEffect, useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, Users, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import {
  assignInstructors,
} from "@/modules/courses/actions/assign-instructors.action";
import { createAssignmentRequest } from "@/modules/courses/actions/create-assignment-request.action";
import { resolveAssignmentRequest } from "@/modules/courses/actions/resolve-assignment-request.action";
import type { InstructorOption } from "@/modules/courses/types/curriculum";
import type { AssignmentRequest } from "@/modules/courses/types/assignment-request";
import { getOrdinalSuffix } from "@/shared/utils/utils";
import { Badge } from "@/shared/components/ui/badge";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Label } from "@/shared/components/ui/label";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupInput,
} from "@/shared/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Button } from "@/shared/components/ui/button";

export type AssignableCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  curriculum: {
    id?: string;
    curriculumId: string;
    yearLevel: number[];
    semester: string;
    curriculum?: { id?: string; name: string } | null;
    instructors?: { id: string; name: string; email?: string }[];
  }[];
};

type AssignInstructorsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The course to assign instructors for. */
  course: AssignableCourse;
  /** All available instructors (from `getInstructors`). */
  instructors: InstructorOption[];
  /** Optional pre-selected curriculum ID. */
  defaultCurriculumId?: string;
  /** Called after a successful assignment. */
  onSuccess?: () => void;
  /**
   * The caller may rewrite the roster freely (PC / ADMIN): the original `set`
   * semantics. When false the caller is an instructor and is add-only — they can
   * never remove a colleague, and adding someone to a placement they are not on
   * becomes an invite the chair must approve. Defaults to true so callers that
   * predate the request flow keep their direct behaviour.
   */
  canManageRoster?: boolean;
  /** The caller's user id; required for add-only routing and roster detection. */
  me?: string;
  /** The caller's own open requests on this course, offered for cancellation. */
  myPendingRequests?: AssignmentRequest[];
};

/**
 * Faculty / Program Chair / Dean Staff assign instructors to a course+curriculum
 * placement. For a chair/admin this is the direct roster editor; for an
 * instructor it is an add-only surface that seats colleagues on a placement they
 * already teach, or raises an invite request to the program's chair for one they
 * do not.
 */
export function AssignInstructorsDialog({
  open,
  onOpenChange,
  course,
  instructors,
  defaultCurriculumId,
  onSuccess,
  canManageRoster = true,
  me,
  myPendingRequests = [],
}: AssignInstructorsDialogProps) {
  const router = useRouter();

  const fallbackCurriculumId =
    defaultCurriculumId &&
    course.curriculum.some((c) => c.curriculumId === defaultCurriculumId)
      ? defaultCurriculumId
      : course.curriculum.length > 0
        ? course.curriculum[0].curriculumId
        : "";

  // A direct editor seeds the checklist from the current roster so unchecked
  // entries are removals. An add-only instructor starts empty (nothing to remove)
  // and only ever lists additions.
  const seedInstructorIds = (curriculumId: string) => {
    const entry = course.curriculum.find((c) => c.curriculumId === curriculumId);
    const rostered = entry?.instructors?.map((i) => i.id) ?? [];
    return canManageRoster ? rostered : [];
  };

  const [selectedCurriculumId, setSelectedCurriculumId] = useState(fallbackCurriculumId);
  const [selectedInstructorIds, setSelectedInstructorIds] = useState<string[]>(() =>
    seedInstructorIds(fallbackCurriculumId),
  );
  const [search, setSearch] = useState("");

  // Re-seed the selection (React's "adjust state when a prop changes" pattern)
  // when the dialog opens or the course/default-curriculum props change while
  // it is open — replacing the previous sync-on-open effect.
  const [prevSync, setPrevSync] = useState({ open, course, defaultCurriculumId });
  if (
    prevSync.open !== open ||
    prevSync.course !== course ||
    prevSync.defaultCurriculumId !== defaultCurriculumId
  ) {
    setPrevSync({ open, course, defaultCurriculumId });
    if (open) {
      setSelectedCurriculumId(fallbackCurriculumId);
      setSelectedInstructorIds(seedInstructorIds(fallbackCurriculumId));
      setSearch("");
    }
  }

  const handleCurriculumChange = (curId: string) => {
    setSelectedCurriculumId(curId);
    setSelectedInstructorIds(seedInstructorIds(curId));
  };

  const selectedEntry = course.curriculum.find(
    (c) => c.curriculumId === selectedCurriculumId,
  );
  // In add-only mode the routing depends on whether the caller teaches the seat.
  const onSelectedRoster =
    !!me && (selectedEntry?.instructors?.some((i) => i.id === me) ?? false);
  // Adding is a direct connect only when the caller manages the roster or already
  // teaches the chosen placement; otherwise it is an invite request to the chair.
  const isInviteMode = !canManageRoster && !onSelectedRoster;

  const [assignState, assignAction, isAssigning] = useActionState(
    async (_prev: unknown, formData: FormData) => {
      const curriculumId = String(formData.get("curriculumId") ?? "").trim();
      const instructorIds = formData.getAll("instructorIds") as string[];

      if (!curriculumId || instructorIds.length === 0) {
        return {
          success: false,
          errors: "Please select a curriculum and at least one instructor.",
        };
      }

      if (canManageRoster) {
        return assignInstructors({ courseId: course.id, curriculumId, instructorIds });
      }

      // Add-only: a seated instructor connects colleagues directly; someone off
      // the roster raises an invite the program's chair approves.
      if (onSelectedRoster) {
        return assignInstructors({ courseId: course.id, curriculumId, instructorIds });
      }
      return createAssignmentRequest({
        courseId: course.id,
        curriculumId,
        targetUserIds: instructorIds,
      });
    },
    undefined,
  );

  useEffect(() => {
    if (!assignState) return;

    if (assignState.success) {
      toast.success(isInviteMode ? "Invite request sent." : "Assigned instructors.");
      onOpenChange(false);
      onSuccess?.();
      router.refresh();
    }
  }, [assignState, onOpenChange, onSuccess, router, isInviteMode]);

  // Hide instructors already on the chosen roster in add-only mode: those seats are
  // filled and only additions can be requested, so they must not be selectable.
  const visibleInstructors = useMemo(() => {
    const rosterIds = canManageRoster
      ? new Set<string>()
      : new Set(selectedEntry?.instructors?.map((i) => i.id) ?? []);
    const base = instructors.filter((i) => !rosterIds.has(i.id));
    if (!search.trim()) return base;
    const q = search.toLowerCase();
    return base.filter(
      (i) => i.name.toLowerCase().includes(q) || i.email.toLowerCase().includes(q),
    );
  }, [instructors, search, canManageRoster, selectedEntry]);

  const toggleInstructor = (id: string) => {
    setSelectedInstructorIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  // The caller's own open requests on this exact placement, so they can see and
  // withdraw a pending invite instead of stacking a duplicate (the backend 409s it).
  const pendingForPlacement = useMemo(
    () =>
      myPendingRequests.filter(
        (r) =>
          r.placement.id != null &&
          r.placement.id === selectedEntry?.id,
      ),
    [myPendingRequests, selectedEntry],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-(--width-dialog-flush) sm:w-full sm:max-w-lg max-h-(--max-height-dialog-tall) flex flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center">
            <Users className="size-4 text-primary shrink-0 mr-2" />
            <span className="truncate">
              {canManageRoster
                ? "Assign Instructors to "
                : isInviteMode
                  ? "Request instructors for "
                  : "Add instructors to "}
              <span className="font-mono font-semibold whitespace-nowrap">{course.courseCode}</span>
            </span>
          </DialogTitle>
          <DialogDescription>
            {course.title} — {course.units} {course.units === 1 ? "unit" : "units"}
          </DialogDescription>
        </DialogHeader>

        <form action={assignAction} className="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5">
          {course.curriculum.length > 0 ? (
            <fieldset className="flex flex-col gap-1.5 min-w-0">
              <Label htmlFor="curriculum-select">
                Curriculum Placement
              </Label>
              <Select
                name="curriculumId"
                value={selectedCurriculumId}
                onValueChange={handleCurriculumChange}
              >
                <SelectTrigger id="curriculum-select" className="w-full">
                  <SelectValue placeholder="Select curriculum" />
                </SelectTrigger>
                <SelectContent>
                  {course.curriculum.map((entry) => (
                    <SelectItem
                      key={entry.id ?? entry.curriculumId}
                      value={entry.curriculumId}
                    >
                      {entry.curriculum?.name ?? entry.curriculumId} ·{" "}
                      {entry.yearLevel.map((lvl) => `${lvl}${getOrdinalSuffix(lvl)} Year`).join("/")} ·{" "}
                      {entry.semester}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </fieldset>
          ) : (
            <p className="text-xs text-muted-foreground">
              This course has no curriculum placement yet.
            </p>
          )}

          {isInviteMode && (
            <p className="text-xs text-muted-foreground">
              You are not on this placement&rsquo;s roster, so this sends an invite
              request the program chair approves.
            </p>
          )}

          {pendingForPlacement.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-chart-3/30 bg-chart-3/5 p-2.5">
              <span className="text-xs font-semibold text-chart-3">
                You have a pending request here
              </span>
              {pendingForPlacement.map((r) => (
                <PendingRequestRow key={r.id} request={r} />
              ))}
            </div>
          )}

          {/* Instructor checklist */}
          <fieldset className="flex flex-col gap-2 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <Label className="shrink-0">
                {canManageRoster
                  ? `Faculty / Instructors (${selectedInstructorIds.length} selected)`
                  : `Add faculty (${selectedInstructorIds.length} selected)`}
              </Label>
              {instructors.length > 3 && (
                <InputGroup className="w-full sm:w-48">
                  <InputGroupAddon>
                    <InputGroupText>
                      <Search />
                    </InputGroupText>
                  </InputGroupAddon>
                  <InputGroupInput
                    placeholder="Filter faculty..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-7"
                  />
                </InputGroup>
              )}
            </div>

            <div className="rounded-lg border bg-card overflow-hidden">
              <ScrollArea className="h-56 w-full">
                <div className="p-2 space-y-1">
                  {instructors.length === 0 ? (
                    <p className="text-muted-foreground py-6 text-center text-xs">
                      No instructors found.
                    </p>
                  ) : visibleInstructors.length === 0 ? (
                    <p className="text-muted-foreground py-6 text-center text-xs">
                      {search.trim()
                        ? `No faculty matching \u201C${search}\u201D.`
                        : "Everyone available is already assigned."}
                    </p>
                  ) : (
                    visibleInstructors.map((instructor) => {
                      const isChecked = selectedInstructorIds.includes(instructor.id);
                      return (
                        <label
                          key={instructor.id}
                          className="flex cursor-pointer items-center justify-between gap-2.5 rounded-md px-2.5 py-1.5 text-xs hover:bg-muted/60 transition-colors border border-transparent hover:border-border/50"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <Checkbox
                              name="instructorIds"
                              value={instructor.id}
                              checked={isChecked}
                              onCheckedChange={() => toggleInstructor(instructor.id)}
                              className="shrink-0"
                            />
                            <div className="flex flex-col min-w-0 flex-1">
                              <span className="font-medium text-foreground truncate">
                                {instructor.name}
                              </span>
                              <span className="text-muted-foreground text-xs truncate">
                                {instructor.email}
                              </span>
                            </div>
                          </div>
                          {canManageRoster && isChecked && (
                            <span className="text-xs uppercase font-mono px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium shrink-0">
                              Assigned
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </div>
          </fieldset>

          {/* Action feedback */}
          {assignState?.success === false && assignState.errors ? (
            <p className="text-destructive text-xs shrink-0">{assignState.errors}</p>
          ) : null}

          <DialogFooter className="shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={
                isAssigning ||
                instructors.length === 0 ||
                selectedInstructorIds.length === 0
              }
            >
              {isAssigning ? (
                <>
                  <Loader2 className="size-3.5 animate-spin mr-1" />
                  {isInviteMode ? "Sending\u2026" : "Saving\u2026"}
                </>
              ) : isInviteMode ? (
                "Send invite request"
              ) : (
                "Save Assignments"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A single open request the caller raised here, with a withdraw affordance. */
function PendingRequestRow({ request }: { request: AssignmentRequest }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const label =
    request.kind === "SELF_JOIN"
      ? "Join request pending"
      : `Invite for ${request.target.name} pending`;

  const handleCancel = () => {
    startTransition(async () => {
      const result = await resolveAssignmentRequest({
        requestId: request.id,
        action: "cancel",
      });
      if (result.success) {
        toast.success("Request cancelled.");
        router.refresh();
      } else if ("errors" in result && result.errors) {
        toast.error(result.errors);
      } else {
        toast.error("Failed to cancel the request.");
      }
    });
  };

  return (
    <div className="flex items-center justify-between gap-2">
      <Badge variant="warning" size="sm">
        {label}
      </Badge>
      <Button
        type="button"
        size="bare"
        variant="ghost"
        className="size-6"
        disabled={isPending}
        onClick={handleCancel}
        aria-label="Cancel request"
        title="Cancel request"
      >
        {isPending ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <X className="size-3.5 text-muted-foreground" />
        )}
      </Button>
    </div>
  );
}
