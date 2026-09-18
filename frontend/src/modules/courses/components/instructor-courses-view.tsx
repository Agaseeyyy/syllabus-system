"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FilePlus2,
  Pencil,
  Eye,
  GraduationCap,
  ArrowRight,
  PlusIcon,
  Share2,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import type { InstructorCourse } from "@/modules/courses/types";
import type { CurriculumOption, InstructorOption } from "@/modules/courses/types/curriculum";
import { CourseFormDrawer } from "@/modules/courses/components/course-form-drawer";
import { AssignInstructorsDialog } from "@/modules/courses/components/assign-instructors-dialog";
import { normalizeSemesterValue } from "@/modules/courses/lib/schemas";
import {
  canCreateSyllabusForPlacement,
  getPlacementTermLabel,
} from "@/modules/courses/utils/academic-term";
import type { InstructorSyllabus } from "@/shared/types/instructor-syllabus";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import { StatusBadge, CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/shared/components/ui/context-menu";
import { cn } from "@/shared/utils/utils";

const statusVariantMap: Record<string, "Draft" | "Pending Review" | "Revision Needed" | "Approved"> = {
  DRAFT: "Draft",
  PENDING: "Pending Review",
  REVISION: "Revision Needed",
  APPROVED: "Approved",
};

type Props = {
  courses: InstructorCourse[];
  syllabi: InstructorSyllabus[];
  curricula?: CurriculumOption[];
  instructors?: InstructorOption[];
  currentAcademicYear: string;
  currentSemester?: string | null;
  filtersActive?: boolean;
};

function findSyllabus(
  syllabi: InstructorSyllabus[],
  courseId: string,
  curriculumId: string,
  academicYear: string,
) {
  const matches = syllabi.filter(
    (s) =>
      s.courses.id === courseId &&
      s.curriculum?.id === curriculumId &&
      s.academicYear === academicYear,
  );
  return matches.find((s) => !s.archived) ?? matches[0] ?? null;
}

// The newest approved syllabus for this placement in another academic year. A
// curriculum runs for several years, so each year needs its own syllabus; this
// only offers a jump to the earlier copy and never blocks creation.
function findPriorApprovedSyllabus(
  syllabi: InstructorSyllabus[],
  courseId: string,
  curriculumId: string,
  academicYear: string,
) {
  const approved = syllabi.filter(
    (s) =>
      s.status === "APPROVED" &&
      s.courses.id === courseId &&
      s.curriculum?.id === curriculumId &&
      s.academicYear !== academicYear,
  );
  return approved.sort((a, b) => b.academicYear.localeCompare(a.academicYear))[0] ?? null;
}

function getAcademicYearLabel(yearLevels: number[]) {
  if (!yearLevels.length) return "—";
  return yearLevels.length === 1
    ? `Year ${yearLevels[0]}`
    : `Years ${yearLevels.join(", ")}`;
}

export function InstructorCoursesView({
  courses,
  syllabi,
  curricula = [],
  instructors = [],
  currentAcademicYear,
  currentSemester = null,
  filtersActive = false,
}: Props) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<{
    course: InstructorCourse;
    defaultCurriculumId?: string;
  } | null>(null);

  if (courses.length === 0) {
    return (
      <>
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-16 text-center bg-card/10 text-muted-foreground">
          <div className="rounded-2xl bg-muted/40 p-4 border">
            <GraduationCap className="size-8 text-muted-foreground/65" />
          </div>
          <div className="max-w-sm">
            <p className="text-sm font-semibold text-foreground">
              {filtersActive ? "No matching courses" : "No assigned courses"}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {filtersActive
                ? "No course placement matches these filters. Clear them to see the rest."
                : "You don't have any assigned courses in this academic year yet."}
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => setCreateOpen(true)}
            className="mt-2 gap-1.5"
          >
            <PlusIcon className="size-4" />
            Create Course
          </Button>
        </div>

        <CourseFormDrawer
          open={createOpen}
          onOpenChange={setCreateOpen}
          mode="create"
          curricula={curricula}
          instructors={instructors}
        />
      </>
    );
  }

  // Flatten the courses and their curriculum mappings into distinct cards
  const courseAssignments = courses.flatMap((course) => {
    if (course.curriculum.length === 0) {
      return [
        {
          course,
          entry: null as InstructorCourse["curriculum"][number] | null,
          key: course.id,
        },
      ];
    }
    return course.curriculum.map((entry) => ({
      course,
      entry: entry as InstructorCourse["curriculum"][number] | null,
      key: `${course.id}-${entry.id}`,
    }));
  });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">Assigned Courses</h2>
          <p className="text-xs text-muted-foreground">
            {courseAssignments.length} {courseAssignments.length === 1 ? "course placement" : "course placements"}
            {" · "}
            {currentSemester
              ? `Active term ${currentAcademicYear} ${currentSemester}`
              : `active for ${currentAcademicYear}`}
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => setCreateOpen(true)}
          className="gap-1.5"
        >
          <PlusIcon className="size-4" />
          Add Course
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
      {courseAssignments.map(({ course, entry, key }) => {
        if (!entry) {
          return (
            <Card
              key={key}
              className="relative overflow-hidden bg-card/40 border opacity-85 flex flex-col justify-between"
            >
              <CardContent className="p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <CourseCodeBadge code={course.courseCode} color="secondary" />
                  <span className="text-xs text-muted-foreground font-mono">
                    {course.units} {course.units === 1 ? "unit" : "units"}
                  </span>
                </div>
                <div>
                  <h2 className="font-medium text-base leading-snug tracking-tight text-foreground">
                    {course.title}
                  </h2>
                </div>
                <div className="pt-3 border-t border-border/50">
                  <span className="text-xs text-muted-foreground italic">No curriculum assigned.</span>
                </div>
              </CardContent>
            </Card>
          );
        }

        const syllabus = findSyllabus(
          syllabi,
          course.id,
          entry.curriculumId,
          currentAcademicYear,
        );

        const priorApproved = syllabus
          ? null
          : findPriorApprovedSyllabus(syllabi, course.id, entry.curriculumId, currentAcademicYear);

        const canCreateSyllabus = canCreateSyllabusForPlacement(
          entry.semester,
          currentSemester,
        );
        const unavailableReason = getPlacementTermLabel(entry.semester, currentSemester);

        const createHref =
          `/instructors/syllabi-list/create-syllabus` +
          `?courseId=${encodeURIComponent(course.id)}` +
          `&curriculumId=${encodeURIComponent(entry.curriculumId)}` +
          `&academicYear=${encodeURIComponent(currentAcademicYear)}` +
          `&semester=${encodeURIComponent(normalizeSemesterValue(entry.semester))}` +
          `&yearLevel=${encodeURIComponent(String(entry.yearLevel[0] ?? 1))}`;

        // Dynamic status badge styling
        const status = syllabus?.status ?? "NONE";
        const isDraft = status === "DRAFT" || status === "REVISION";

        const targetHref = syllabus
          ? `/instructors/syllabi-list/${syllabus.id}`
          : createHref;

        const isCardClickable = Boolean(syllabus) || canCreateSyllabus;

        const cardContent = (
          <Card
            className={cn(
              "relative overflow-hidden group/card bg-card/40 border transition-all duration-300 flex flex-col select-none",
              isCardClickable
                ? "cursor-pointer hover:-translate-y-1 hover:border-primary/30 hover:shadow-md hover:bg-card/70"
                : "opacity-90",
            )}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest("button, a, [data-prevent-card-click]")) return;
              if (!isCardClickable) return;
              router.push(targetHref);
            }}
          >
            <CardContent className="p-5 flex flex-col gap-4 h-full">
              {/* Monospace Code Tag & Units Badge + Quick Assign */}
              <div className="flex items-center justify-between">
                <CourseCodeBadge code={course.courseCode} color="secondary" />
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-1.5 text-xs gap-1 text-muted-foreground hover:text-foreground rounded"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAssignTarget({ course, defaultCurriculumId: entry.curriculumId });
                    }}
                    title="Assign Instructors"
                    data-prevent-card-click
                  >
                    <UserPlus className="size-3" />
                    <span>Assign</span>
                  </Button>
                  <span className="text-xs text-muted-foreground font-mono font-medium">
                    {course.units} {course.units === 1 ? "unit" : "units"}
                  </span>
                </div>
              </div>

              {/* Title & Curriculum Details */}
              <div>
                <h2 className="font-medium text-base leading-snug tracking-tight text-foreground group-hover/card:text-primary transition-colors">
                  {course.title}
                </h2>
                <div className="flex flex-col gap-1 mt-2">
                  <span className="text-xs text-muted-foreground font-medium">
                    {entry.curriculum.name}
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs font-mono text-foreground/70 uppercase bg-muted/60 px-1.5 py-0.5 rounded border">
                      {getAcademicYearLabel(entry.yearLevel)}
                    </span>
                    <Badge variant="secondary" className="text-xs font-medium py-0 px-2 bg-muted/40 hover:bg-muted border border-border/50">
                      {normalizeSemesterValue(entry.semester)}
                    </Badge>
                  </div>
                  {entry.instructors && entry.instructors.length > 0 && (
                    <div className="flex items-center gap-1.5 mt-2 text-xs text-muted-foreground">
                      <Users className="size-3 text-primary shrink-0" />
                      <span className="truncate">
                        {entry.instructors.map((i) => i.name).join(", ")}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Syllabus Draft status area & Trigger Button */}
              <div className="mt-auto pt-4 border-t border-border/50 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                    Syllabus
                  </span>
                  {syllabus ? (
                    <StatusBadge status={statusVariantMap[status] ?? status} />
                  ) : (
                    <span className="text-xs font-mono text-muted-foreground uppercase italic">
                      {`No ${currentAcademicYear} syllabus`}
                    </span>
                  )}
                </div>

                {syllabus ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={isDraft ? "default" : "outline"}
                    className="w-full text-xs gap-1.5 group-hover/card:border-primary/20 transition-all duration-300 pointer-events-none"
                    tabIndex={-1}
                  >
                    {isDraft ? (
                      <>
                        <Pencil className="size-3.5" />
                        <span>Continue Draft</span>
                      </>
                    ) : (
                      <>
                        <Eye className="size-3.5" />
                        <span>View Syllabus</span>
                      </>
                    )}
                    <ArrowRight className="size-3.5 ml-auto opacity-0 -translate-x-1 group-hover/card:opacity-100 group-hover/card:translate-x-0 transition-all duration-300" />
                  </Button>
                ) : canCreateSyllabus ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full text-xs gap-1.5 border border-dashed hover:border-primary/20 hover:bg-primary/5 transition-all duration-300 pointer-events-none"
                    tabIndex={-1}
                  >
                    <FilePlus2 className="size-3.5" />
                    <span>Create Syllabus</span>
                    <ArrowRight className="size-3.5 ml-auto opacity-0 -translate-x-1 group-hover/card:opacity-100 group-hover/card:translate-x-0 transition-all duration-300" />
                  </Button>
                ) : (
                  <p className="w-full rounded-md border border-dashed px-3 py-1.5 text-center text-xs text-muted-foreground">
                    {unavailableReason}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        );

        return (
          <ContextMenu key={key}>
            <ContextMenuTrigger asChild>
              {cardContent}
            </ContextMenuTrigger>
            <ContextMenuContent className="w-48">
              {syllabus ? (
                <>
                  <ContextMenuItem onClick={() => router.push(`/instructors/syllabi-list/${syllabus.id}`)}>
                    {isDraft ? <Pencil className="size-3.5" /> : <Eye className="size-3.5" />}
                    <span>{isDraft ? "Continue Draft" : "View Syllabus"}</span>
                  </ContextMenuItem>
                  {syllabus.status === "APPROVED" ? (
                    <ContextMenuItem
                      onClick={async () => {
                        try {
                          const res = await fetch(`/api/v1/syllabus/${syllabus.id}/public-share`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ isPublic: true }),
                          });
                          if (res.ok) {
                            const data = await res.json();
                            const token = data.resources?.publicShareToken;
                            if (token) {
                              const url = `${window.location.origin}/public/syllabus/${token}`;
                              await navigator.clipboard.writeText(url);
                              toast.success("Public share link copied to clipboard!");
                            }
                          }
                        } catch {
                          toast.error("Failed to copy public link");
                        }
                      }}
                    >
                      <Share2 className="size-3.5" />
                      <span>Copy Public Link</span>
                    </ContextMenuItem>
                  ) : (
                    <ContextMenuItem
                      disabled
                      title="Public share link is available once the syllabus is approved"
                      className="opacity-50"
                    >
                      <Share2 className="size-3.5" />
                      <span>Copy Public Link</span>
                    </ContextMenuItem>
                  )}
                  <ContextMenuSeparator />
                  <ContextMenuItem onClick={() => router.push(createHref)}>
                    <FilePlus2 className="size-3.5" />
                    <span>Create New Version</span>
                  </ContextMenuItem>
                </>
              ) : (
                <>
                  {canCreateSyllabus ? (
                    <ContextMenuItem onClick={() => router.push(createHref)}>
                      <FilePlus2 className="size-3.5" />
                      <span>Create Syllabus</span>
                    </ContextMenuItem>
                  ) : (
                    <ContextMenuItem disabled className="opacity-50">
                      <FilePlus2 className="size-3.5" />
                      <span>{unavailableReason}</span>
                    </ContextMenuItem>
                  )}
                  {priorApproved ? (
                    <ContextMenuItem
                      onClick={() =>
                        router.push(`/instructors/syllabi-list/${priorApproved.id}`)
                      }
                    >
                      <Eye className="size-3.5" />
                      <span>{`View ${priorApproved.academicYear} syllabus`}</span>
                    </ContextMenuItem>
                  ) : null}
                </>
              )}
              <ContextMenuSeparator />
              <ContextMenuItem
                onClick={() =>
                  setAssignTarget({
                    course,
                    defaultCurriculumId: entry.curriculumId,
                  })
                }
              >
                <UserPlus className="size-3.5" />
                <span>Assign Instructors</span>
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        );
      })}
      </div>

      <CourseFormDrawer
        open={createOpen}
        onOpenChange={setCreateOpen}
        mode="create"
        curricula={curricula}
        instructors={instructors}
      />

      {assignTarget && (
        <AssignInstructorsDialog
          open={!!assignTarget}
          onOpenChange={(open) => !open && setAssignTarget(null)}
          course={assignTarget.course}
          instructors={instructors}
          defaultCurriculumId={assignTarget.defaultCurriculumId}
        />
      )}
    </div>
  );
}
