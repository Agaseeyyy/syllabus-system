"use client";

import { useTransition, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Calendar, CalendarX2, KeyRound, RotateCcw, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { Switch } from "@/shared/components/ui/switch";
import { Badge } from "@/shared/components/ui/badge";
import { updateSettings } from "@/modules/settings/actions/update-settings.action";
import { getTermSyllabusCount } from "@/modules/settings/actions/get-term-syllabus-count.action";
import type { Settings } from "@/modules/settings/types/settings";
import { getDynamicAcademicYear } from "@/shared/utils/utils";
import { relativeTime } from "@/shared/utils/relative-time";
import { TermDurationControl } from "@/modules/settings/components/term-duration-control";
import { TermImpactPreview } from "@/modules/settings/components/term-impact-preview";
import { SettingsMaintenanceCard } from "@/modules/settings/components/settings-maintenance-card";
import { SettingsContextRibbon } from "@/modules/settings/components/settings-context-ribbon";

interface SettingsFormProps {
  settings: Settings;
  isAdmin?: boolean;
  isProgramChair?: boolean;
  standardsOnly?: boolean;
  initialTab?: string;
  /** Server-rendered AI tab, passed in so its markup stays out of this bundle. */
  aiPanel?: ReactNode;
  /** Server-rendered runtime disclosure for the governance tab. */
  runtimePanel?: ReactNode;
  standardsPanel?: ReactNode;
}

interface SavePayload {
  academicYear: string;
  semester: string;
  termWeeks: number;
  syllabusDeadlineAt: string | null;
  isReset: boolean;
}

// datetime-local expects "YYYY-MM-DDTHH:mm" in the viewer's local time.
function toLocalInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function toDeadlineIso(localValue: string): string | null {
  if (!localValue) return null;
  const date = new Date(localValue);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const TAB_VALUES = ["academic", "standards", "ai", "governance"] as const;

export function SettingsForm({
  settings,
  isAdmin = false,
  isProgramChair = false,
  standardsOnly = false,
  initialTab,
  aiPanel,
  runtimePanel,
  standardsPanel,
}: SettingsFormProps) {
  const defaultTab = standardsOnly
    ? "standards"
    : initialTab && (TAB_VALUES as readonly string[]).includes(initialTab)
      ? initialTab
      : "academic";
  const [academicYear, setAcademicYear] = useState(settings.academicYear);
  const [semester, setSemester] = useState(settings.semester);
  const [termWeeks, setTermWeeks] = useState(settings.termWeeks);
  const [deadlineDraft, setDeadlineDraft] = useState(
    settings.syllabusDeadlineAt ? toLocalInputValue(settings.syllabusDeadlineAt) : "",
  );
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
  const [includeArchive, setIncludeArchive] = useState(true);
  const [pendingArchiveCount, setPendingArchiveCount] = useState<number | null>(null);
  const [pendingSave, setPendingSave] = useState<SavePayload | null>(null);
  const [extraYears, setExtraYears] = useState(0);

  const dynamicYears = getDynamicAcademicYear({ extraYears });
  const yearValues = dynamicYears.map((year) => year.full);
  const defaultResetYear =
    dynamicYears.find((year) => year.current)?.full ?? "2026-2027";
  const storedYearOutsideWindow =
    settings.academicYear !== "" && !yearValues.includes(settings.academicYear);
  const deadlineValue = toDeadlineIso(deadlineDraft);
  const savedDeadlineValue = settings.syllabusDeadlineAt
    ? new Date(settings.syllabusDeadlineAt).toISOString()
    : null;
  const hasChanges =
    academicYear !== settings.academicYear ||
    semester !== settings.semester ||
    termWeeks !== settings.termWeeks ||
    deadlineValue !== savedDeadlineValue;

  function handleDiscard() {
    setAcademicYear(settings.academicYear);
    setSemester(settings.semester);
    setTermWeeks(settings.termWeeks);
    setDeadlineDraft(
      settings.syllabusDeadlineAt ? toLocalInputValue(settings.syllabusDeadlineAt) : "",
    );
    toast.info("Unsaved modifications reverted");
  }

  function doSave(payload: SavePayload, archiveOldTerm: boolean) {
    startTransition(async () => {
      const result = await updateSettings(
        payload.academicYear,
        payload.semester,
        payload.termWeeks,
        payload.syllabusDeadlineAt,
        archiveOldTerm,
      );
      if (!result.ok) {
        toast.error(result.error || "Failed to save settings");
        return;
      }
      if (payload.isReset) {
        setAcademicYear(payload.academicYear);
        setSemester(payload.semester);
        setTermWeeks(payload.termWeeks);
        setDeadlineDraft(
          payload.syllabusDeadlineAt ? toLocalInputValue(payload.syllabusDeadlineAt) : "",
        );
      }
      const base = payload.isReset
        ? "Settings reset to standard CHED defaults"
        : "Settings saved successfully. Changes apply immediately";
      toast.success(
        result.archivedCount > 0
          ? `${base}. ${result.archivedCount} syllabi archived to the repository.`
          : base,
      );
      router.refresh();
    });
  }

  function requestSave(payload: SavePayload) {
    const yearChanged = payload.academicYear !== settings.academicYear;
    const termWillChange = yearChanged || payload.semester !== settings.semester;
    // Mirrors the backend guard: an unset prior year has nothing to archive.
    if (!termWillChange || settings.academicYear === "") {
      doSave(payload, true);
      return;
    }
    setIncludeArchive(true);
    setPendingArchiveCount(null);
    setPendingSave(payload);
    setArchiveDialogOpen(true);
    // Scope the count like the backend: a year change covers all old-year semesters.
    void getTermSyllabusCount(
      settings.academicYear,
      yearChanged ? undefined : settings.semester,
    ).then(setPendingArchiveCount);
  }

  function handleSave() {
    requestSave({
      academicYear,
      semester,
      termWeeks,
      syllabusDeadlineAt: deadlineValue,
      isReset: false,
    });
  }

  function handleResetToDefaults() {
    requestSave({
      academicYear: defaultResetYear,
      semester: "1st Semester",
      termWeeks: 18,
      syllabusDeadlineAt: savedDeadlineValue,
      isReset: true,
    });
  }

  function confirmArchiveDialog() {
    setArchiveDialogOpen(false);
    if (pendingSave) {
      doSave(pendingSave, includeArchive);
    }
  }

  // A year change covers the whole old year; a semester change names the old semester.
  const archiveScopeLabel = pendingSave
    ? pendingSave.academicYear !== settings.academicYear
      ? `AY ${settings.academicYear}`
      : `AY ${settings.academicYear} (${settings.semester})`
    : "";

  return (
    <div className="flex flex-col gap-6 w-full max-w-7xl mx-auto">
      {/* Top Academic Context Ribbon */}
      <SettingsContextRibbon
        isAdmin={isAdmin}
        isProgramChair={isProgramChair}
        academicYear={academicYear}
        semester={semester}
        termWeeks={termWeeks}
      />

      {/* Main Tabs Navigation */}
      <Tabs defaultValue={defaultTab}>
        <TabsList
          className={
            standardsOnly
              ? "w-fit max-w-full justify-start"
              : "w-full justify-start overflow-x-auto overflow-y-hidden"
          }
        >
          {standardsPanel && <TabsTrigger value="standards">Program Standards & Lists</TabsTrigger>}
          {!standardsOnly && (
            <>
              <TabsTrigger value="academic">
                <Calendar className="size-4" />
                <span>Academic Calendar</span>
              </TabsTrigger>
              <TabsTrigger value="ai">
                <KeyRound className="size-4" />
                <span>{isAdmin ? "AI & API Keys" : "AI & Model Policies"}</span>
              </TabsTrigger>
              <TabsTrigger value="governance">
                <ShieldCheck className="size-4" />
                <span>Runtime & Governance</span>
              </TabsTrigger>
            </>
          )}
        </TabsList>
        {standardsPanel && <TabsContent value="standards" className="mt-6">{standardsPanel}</TabsContent>}

        {!standardsOnly && (
          <>
        {/* TAB 1: Academic Calendar (Primary functional form) */}
        <TabsContent value="academic" className="mt-4">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 flex flex-col gap-6">
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle>
                      Academic Term Parameters
                    </CardTitle>
                    {hasChanges ? (
                      <Badge variant="outline" tint="chart-3">
                        Unsaved Changes
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Last saved {relativeTime(settings.updatedAt)}
                      </span>
                    )}
                  </div>
                  <CardDescription>
                    These values drive the default academic period when instructors create syllabi,
                    generate AI draft schedules, and produce official course outlines.
                  </CardDescription>
                </CardHeader>

                <CardContent>
                  <div className="flex flex-col gap-5">
                    {/* Academic Year */}
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="academic-year">
                          Academic Year
                        </Label>
                        <span className="text-xs text-muted-foreground">Annual cycle period</span>
                      </div>
                      <Select
                        value={academicYear}
                        onValueChange={(value) => {
                          if (value === yearValues[yearValues.length - 1]) {
                            setExtraYears((n) => n + 1);
                          }
                          setAcademicYear(value);
                        }}
                      >
                        <SelectTrigger id="academic-year" className="h-9">
                          <SelectValue placeholder="Select academic year" />
                        </SelectTrigger>
                        <SelectContent>
                          {storedYearOutsideWindow && (
                            <SelectItem value={settings.academicYear}>
                              {settings.academicYear}
                              <span className="text-muted-foreground">
                                {" "}
                                · currently stored
                              </span>
                            </SelectItem>
                          )}
                          {yearValues.map((year) => (
                            <SelectItem key={year} value={year}>
                              {year}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Reflected on syllabus header blocks, institutional archives, and export cover
                        sheets.
                      </p>
                    </div>

                    {/* Semester */}
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="semester">
                          Active Semester
                        </Label>
                        <span className="text-xs text-muted-foreground">
                          Current instructional term
                        </span>
                      </div>
                      <Select value={semester} onValueChange={setSemester}>
                        <SelectTrigger id="semester" className="h-9">
                          <SelectValue placeholder="Select semester" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1st Semester">1st Semester</SelectItem>
                          <SelectItem value="2nd Semester">2nd Semester</SelectItem>
                          <SelectItem value="Midterm">Midterm Term</SelectItem>
                          <SelectItem value="Summer">Summer Term</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Determines active course assignments and submission deadlines for faculty.
                      </p>
                    </div>

                    <TermDurationControl weeks={termWeeks} onChange={setTermWeeks} />

                    {/* Syllabus Deadline */}
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="syllabus-deadline">
                          Syllabus Deadline
                        </Label>
                        <span className="text-xs text-muted-foreground">
                          Closes syllabus submission
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Input
                          id="syllabus-deadline"
                          type="datetime-local"
                          value={deadlineDraft}
                          onChange={(event) => setDeadlineDraft(event.target.value)}
                          className="h-9"
                        />
                        {deadlineDraft ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setDeadlineDraft("")}
                          >
                            <CalendarX2 className="size-3.5" />
                            <span>No deadline</span>
                          </Button>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Once this moment passes, creating drafts and submitting for review are
                        blocked for everyone except admins. Leave empty to keep the window open
                        for the whole term.
                      </p>
                    </div>
                  </div>
                </CardContent>

                <CardFooter className="justify-between">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={!hasChanges || isPending}
                    onClick={handleDiscard}
                  >
                    <RotateCcw className="size-3.5" />
                    <span>Discard Changes</span>
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    disabled={!hasChanges || isPending}
                    onClick={handleSave}
                  >
                    <Save className="size-3.5" />
                    <span>{isPending ? "Saving..." : "Save Settings"}</span>
                  </Button>
                </CardFooter>
              </Card>
            </div>

            {/* Live Impact & Preview Section */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <TermImpactPreview termWeeks={termWeeks} />
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: AI configuration (admin form, or the safe staff view) */}
        <TabsContent value="ai" className="mt-4">
          {aiPanel}
        </TabsContent>

        {/* TAB 3: Governance & System Runtime */}
        <TabsContent value="governance" className="mt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {runtimePanel}

            {/* Maintenance & Reset Zone (Admins only) */}
            {isAdmin && (
              <SettingsMaintenanceCard
                defaultResetYear={defaultResetYear}
                isPending={isPending}
                onReset={handleResetToDefaults}
              />
            )}
          </div>
        </TabsContent>
          </>
        )}
      </Tabs>

      {!standardsOnly && <AlertDialog open={archiveDialogOpen} onOpenChange={setArchiveDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive the previous term?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingSave &&
                (pendingArchiveCount === null
                  ? `Counting active syllabi from ${archiveScopeLabel}...`
                  : `${pendingArchiveCount} active syllabi from ${archiveScopeLabel} will move to the Syllabus Repository.`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 p-3">
            <div className="flex flex-col gap-0.5">
              <Label htmlFor="auto-archive-toggle">
                Archive automatically
              </Label>
              <span className="text-xs text-muted-foreground">
                Turn off to save the new term without archiving.
              </span>
            </div>
            <Switch
              id="auto-archive-toggle"
              checked={includeArchive}
              onCheckedChange={setIncludeArchive}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmArchiveDialog}>Save Settings</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>}
    </div>
  );
}
