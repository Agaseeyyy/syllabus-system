"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import {
  COURSE_GRADING_RULES,
  type GradingProfiles,
  type RequirementSchedules,
} from "@syllabus-system/shared";
import { Button } from "@/shared/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { Separator } from "@/shared/components/ui/separator";
import { Input } from "@/shared/components/ui/input";
import { Field, FieldLabel, FieldGroup } from "@/shared/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { cn } from "@/shared/utils/utils";
import { saveSyllabusPolicies } from "../actions/save-standards.action";
import type { Settings } from "../types/settings";

const gradingComponents = [
  ["classStanding", "Class standing"],
  ["examination", "Examination"],
  ["project", "Project"],
] as const;

const defaultPeriods = [
  { id: "midterm", label: "Midterm", timeframe: "" },
  { id: "final", label: "Final Term", timeframe: "" },
] as const;
const defaultSemesters = [
  { value: "1st Semester", label: "1st Semester" },
  { value: "2nd Semester", label: "2nd Semester" },
  { value: "Summer", label: "Summer Term" },
] as const;

function findScheduleForSemester(
  schedules: RequirementSchedules,
  semester: string,
  academicYear: string,
) {
  const matching = schedules.filter((schedule) => schedule.semester === semester);
  return (
    matching.find((schedule) => !schedule.academicYear) ??
    matching.find((schedule) => schedule.academicYear === academicYear) ??
    matching.sort((a, b) => (b.academicYear ?? "").localeCompare(a.academicYear ?? ""))[0]
  );
}

type SemesterScheduleFieldsProps = {
  schedules: RequirementSchedules;
  activeSemester: string;
  academicYear: string;
  disabled: boolean;
  onPeriodChange: (
    semester: string,
    periodId: "midterm" | "final",
    field: "label" | "timeframe",
    value: string,
  ) => void;
};

function SemesterScheduleFields({
  schedules,
  activeSemester,
  academicYear,
  disabled,
  onPeriodChange,
}: SemesterScheduleFieldsProps) {
  const [selectedSemester, setSelectedSemester] = useState(activeSemester);
  const selectedSchedule = findScheduleForSemester(schedules, selectedSemester, academicYear) ?? {
    semester: selectedSemester,
    periods: defaultPeriods.map((period) => ({ ...period })),
  };
  const knownSemesterValues = new Set<string>(defaultSemesters.map((semester) => semester.value));
  const semesterOptions = [
    ...defaultSemesters,
    ...[activeSemester]
      .filter((semester) => !knownSemesterValues.has(semester))
      .map((semester) => ({ value: semester, label: semester })),
  ];

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        Configure one reusable schedule per semester. This selector opens on the active semester in
        Academic Calendar and follows it after that setting is saved. Syllabi use the matching
        semester schedule across academic years.
      </p>
      <FieldGroup className="sm:grid sm:grid-cols-3 sm:items-end">
        <Field>
          <FieldLabel htmlFor="requirement-schedule-semester">Semester schedule</FieldLabel>
          <Select value={selectedSemester} onValueChange={setSelectedSemester}>
            <SelectTrigger
              id="requirement-schedule-semester"
              className="w-full"
              disabled={disabled}
            >
              <SelectValue placeholder="Choose a semester" />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectGroup>
                {semesterOptions.map((semester) => (
                  <SelectItem key={semester.value} value={semester.value}>
                    {semester.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      </FieldGroup>
      <div className="flex flex-col gap-5">
        {selectedSchedule.periods.map((period) => (
          <FieldGroup key={period.id} className="sm:grid sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`period-label-${selectedSemester}-${period.id}`}>
                {period.id === "midterm" ? "Midterm" : "Final"} display label
              </FieldLabel>
              <Input
                id={`period-label-${selectedSemester}-${period.id}`}
                value={period.label}
                disabled={disabled}
                onChange={(event) =>
                  onPeriodChange(selectedSemester, period.id, "label", event.target.value)
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`period-timeframe-${selectedSemester}-${period.id}`}>
                Timeframe
              </FieldLabel>
              <Input
                id={`period-timeframe-${selectedSemester}-${period.id}`}
                value={period.timeframe}
                placeholder="e.g. August–December"
                disabled={disabled}
                onChange={(event) =>
                  onPeriodChange(selectedSemester, period.id, "timeframe", event.target.value)
                }
              />
            </Field>
          </FieldGroup>
        ))}
      </div>
      {!schedules.some((schedule) => schedule.semester === selectedSemester) && (
        <p className="text-sm text-muted-foreground">
          No timeframe is saved for this semester yet. Enter both periods to enable autofill.
        </p>
      )}
    </div>
  );
}

export function SyllabusPoliciesEditor({ settings }: { settings: Settings }) {
  const [profiles, setProfiles] = useState<GradingProfiles>(
    settings.gradingProfiles ?? COURSE_GRADING_RULES,
  );
  const [schedules, setSchedules] = useState<RequirementSchedules>(
    settings.requirementSchedules ?? [],
  );
  const hasIncompleteSchedules = schedules.some((schedule) =>
    schedule.periods.some((period) => !period.label.trim() || !period.timeframe.trim()),
  );
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function save() {
    startTransition(async () => {
      const result = await saveSyllabusPolicies({
        gradingProfiles: profiles,
        requirementSchedules: schedules,
        standardsRevision: settings.standardsRevision ?? 1,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Syllabus policies saved.");
      router.refresh();
    });
  }

  function updateSelectedPeriod(
    semester: string,
    periodId: "midterm" | "final",
    field: "label" | "timeframe",
    value: string,
  ) {
    setSchedules((current) => {
      const existing = findScheduleForSemester(current, semester, settings.academicYear);
      const periods = (existing?.periods ?? defaultPeriods).map((period) =>
        period.id === periodId ? { ...period, [field]: value } : period,
      );
      return [
        ...current.filter((schedule) => schedule.semester !== semester),
        { semester, periods },
      ];
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-lg border bg-card">
        <Collapsible defaultOpen>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="group w-full justify-between">
              Grading profiles
              <ChevronDown
                aria-hidden="true"
                data-icon="inline-end"
                className="transition-transform group-data-[state=open]:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="flex flex-col gap-4">
              <Separator />
              <div className="flex flex-col gap-4 px-4 pb-4">
                <p className="text-sm text-muted-foreground">
                  Course lab hours select the profile. Template formulas and percentage cells use
                  these weights; instructors edit assessment descriptions.
                </p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Course type</TableHead>
                      {gradingComponents.map(([key, label]) => (
                        <TableHead key={key}>{label} (%)</TableHead>
                      ))}
                      <TableHead>Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(["NON_LAB", "LAB"] as const).map((type) => {
                      const total = Object.values(profiles[type]).reduce(
                        (sum, weight) => sum + weight,
                        0,
                      );
                      return (
                        <TableRow key={type}>
                          <TableHead scope="row">{type === "LAB" ? "LAB" : "Non-LAB"}</TableHead>
                          {gradingComponents.map(([key, label]) => (
                            <TableCell key={key}>
                              <Input
                                type="number"
                                min={0}
                                max={100}
                                step="any"
                                className="min-w-20"
                                aria-label={`${type === "LAB" ? "LAB" : "Non-LAB"} ${label} percentage`}
                                value={profiles[type][key]}
                                disabled={pending}
                                onChange={(event) =>
                                  setProfiles((current) => ({
                                    ...current,
                                    [type]: { ...current[type], [key]: Number(event.target.value) },
                                  }))
                                }
                              />
                            </TableCell>
                          ))}
                          <TableCell>
                            <span
                              className={cn(
                                Math.abs(total - 100) > 0.000001
                                  ? "text-destructive"
                                  : "text-muted-foreground",
                              )}
                            >
                              {Number(total.toFixed(4))}%
                            </span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        <Collapsible defaultOpen>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="group w-full justify-between">
              Course requirement schedules
              <ChevronDown
                aria-hidden="true"
                data-icon="inline-end"
                className="transition-transform group-data-[state=open]:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="flex flex-col gap-5">
              <Separator />
              <div className="flex flex-col gap-5 px-4 pb-4">
                <SemesterScheduleFields
                  key={`${settings.updatedAt}:${settings.academicYear}:${settings.semester}`}
                  schedules={schedules}
                  activeSemester={settings.semester}
                  academicYear={settings.academicYear}
                  disabled={pending}
                  onPeriodChange={updateSelectedPeriod}
                />
                <div className="flex flex-wrap justify-between gap-3">
                  <Button disabled={pending || hasIncompleteSchedules} onClick={save}>
                    Save syllabus policies
                  </Button>
                </div>
                {hasIncompleteSchedules && (
                  <p className="text-sm text-destructive">
                    Enter a label and timeframe for each configured semester before saving.
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Drafts use current settings. Submitted and approved syllabi retain their saved
                  grading profiles and schedules.
                </p>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </div>
  );
}
