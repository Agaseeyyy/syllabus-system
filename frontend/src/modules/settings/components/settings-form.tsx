"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Clock,
  Layers,
  Cpu,
  ShieldCheck,
  Save,
  RotateCcw,
  Info,
  Sliders,
  Minus,
  Plus,
  KeyRound,
  Server,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/components/ui/alert-dialog";
import { Switch } from "@/shared/components/ui/switch";
import { Badge } from "@/shared/components/ui/badge";
import { Separator } from "@/shared/components/ui/separator";
import { updateSettings } from "@/modules/settings/actions/update-settings.action";
import { getTermSyllabusCount } from "@/modules/settings/actions/get-term-syllabus-count.action";
import type { Settings } from "@/modules/settings/types/settings";
import { getDynamicAcademicYear, cn } from "@/shared/utils/utils";
import { relativeTime } from "@/shared/utils/relative-time";
import { AiConfigForm } from "@/modules/admin/components/ai-config-form";
import type { AiPublicConfig } from "@/modules/admin/data/get-ai-config";

interface SettingsFormProps {
  settings: Settings;
  aiConfig?: AiPublicConfig | null;
  isAdmin?: boolean;
  initialTab?: string;
}

interface SavePayload {
  academicYear: string;
  semester: string;
  termWeeks: number;
  isReset: boolean;
}

const TERM_PRESETS = [
  {
    name: "Standard CHED Semester",
    weeks: 18,
    desc: "18 weeks · Midterm & Finals followed by dedicated Care Weeks",
  },
  {
    name: "Extended Semester",
    weeks: 19,
    desc: "19 weeks · 1 orientation week, exams & 2 dedicated Care Weeks",
  },
];

export function SettingsForm({
  settings,
  aiConfig,
  isAdmin = false,
  initialTab,
}: SettingsFormProps) {
  const validTabs = ["academic", "ai", "governance"];
  const defaultTab = initialTab && validTabs.includes(initialTab) ? initialTab : "academic";
  const [academicYear, setAcademicYear] = useState(settings.academicYear);
  const [semester, setSemester] = useState(settings.semester ?? "1st Semester");
  const [termWeeks, setTermWeeks] = useState(settings.termWeeks ?? 18);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
  const [includeArchive, setIncludeArchive] = useState(true);
  const [pendingArchiveCount, setPendingArchiveCount] = useState<number | null>(null);
  const [pendingSave, setPendingSave] = useState<SavePayload | null>(null);

  const years = getDynamicAcademicYear().map((year) => year.full);
  const savedSemester = settings.semester ?? "1st Semester";
  const hasChanges =
    academicYear !== settings.academicYear ||
    semester !== (settings.semester ?? "1st Semester") ||
    Number(termWeeks) !== (settings.termWeeks ?? 18);

  const totalWeeks = Math.max(4, Number(termWeeks));
  const midtermExamWeek = Math.max(2, Math.floor((totalWeeks - 2) / 2) + 1);
  const midtermCareWeek = midtermExamWeek + 1;
  const finalExamWeek = Math.max(midtermCareWeek + 1, totalWeeks - 1);
  const finalCareWeek = totalWeeks;

  function handleDiscard() {
    setAcademicYear(settings.academicYear);
    setSemester(settings.semester ?? "1st Semester");
    setTermWeeks(settings.termWeeks ?? 18);
    toast.info("Unsaved modifications reverted");
  }

  function doSave(payload: SavePayload, archiveOldTerm: boolean) {
    startTransition(async () => {
      const result = await updateSettings(
        payload.academicYear,
        payload.semester,
        payload.termWeeks,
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
    const termWillChange = yearChanged || payload.semester !== savedSemester;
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
      yearChanged ? undefined : savedSemester,
    ).then(setPendingArchiveCount);
  }

  function handleSave() {
    requestSave({
      academicYear,
      semester,
      termWeeks: Number(termWeeks),
      isReset: false,
    });
  }

  function handleResetToDefaults() {
    const defaultYear = years[1] ?? "2026-2027";
    requestSave({
      academicYear: defaultYear,
      semester: "1st Semester",
      termWeeks: 18,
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
      : `AY ${settings.academicYear} (${savedSemester})`
    : "";

  return (
    <div className="flex flex-col gap-6 w-full max-w-7xl mx-auto">
      {/* Top Academic Context Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs font-mono font-normal">
            {isAdmin ? "Admin Governance" : "Dean Staff Console"}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-muted-foreground shadow-xs">
            <Calendar className="size-3.5 text-primary" />
            <span className="font-medium text-foreground">AY {academicYear}</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-muted-foreground shadow-xs">
            <Clock className="size-3.5 text-primary" />
            <span className="font-medium text-foreground">{semester}</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-muted-foreground shadow-xs">
            <Layers className="size-3.5 text-primary" />
            <span className="font-medium text-foreground">{termWeeks} Weeks</span>
          </div>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <Tabs defaultValue={defaultTab} className="flex flex-col gap-6">
        <TabsList className="w-full justify-start h-auto p-1 bg-card border border-border/80 rounded-xl gap-1 overflow-x-auto">
          <TabsTrigger
            value="academic"
            className="flex items-center gap-2 py-2 px-3 text-xs md:text-sm rounded-lg data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:shadow-xs"
          >
            <Calendar className="size-4" />
            <span>Academic Calendar</span>
          </TabsTrigger>
          <TabsTrigger
            value="ai"
            className="flex items-center gap-2 py-2 px-3 text-xs md:text-sm rounded-lg data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:shadow-xs"
          >
            <KeyRound className="size-4" />
            <span>{isAdmin ? "AI & API Keys" : "AI & Model Policies"}</span>
          </TabsTrigger>
          <TabsTrigger
            value="governance"
            className="flex items-center gap-2 py-2 px-3 text-xs md:text-sm rounded-lg data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:shadow-xs"
          >
            <ShieldCheck className="size-4" />
            <span>Runtime & Governance</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: Academic Calendar (Primary functional form) */}
        <TabsContent value="academic" className="m-0 focus-visible:outline-hidden">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Form Section */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              <Card className="border-border shadow-xs">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-semibold">
                      Academic Term Parameters
                    </CardTitle>
                    {hasChanges ? (
                      <Badge variant="secondary" className="bg-amber-500/10 text-amber-500 border-amber-500/20 text-xs">
                        Unsaved Changes
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Last saved {relativeTime(settings.updatedAt)}
                      </span>
                    )}
                  </div>
                  <CardDescription>
                    These values drive the default academic period when instructors create syllabi, generate AI draft schedules, and produce official course outlines.
                  </CardDescription>
                </CardHeader>

                <CardContent className="flex flex-col gap-5">
                  {/* Academic Year */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="academic-year" className="text-sm font-medium">
                        Academic Year
                      </Label>
                      <span className="text-xs text-muted-foreground">
                        Annual cycle period
                      </span>
                    </div>
                    <Select value={academicYear} onValueChange={setAcademicYear}>
                      <SelectTrigger id="academic-year" className="h-9">
                        <SelectValue placeholder="Select academic year" />
                      </SelectTrigger>
                      <SelectContent>
                        {years.map((year) => (
                          <SelectItem key={year} value={year}>
                            {year}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Reflected on syllabus header blocks, institutional archives, and export cover sheets.
                    </p>
                  </div>

                  {/* Semester */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="semester" className="text-sm font-medium">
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

                  {/* Term Length (Weeks) */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="term-weeks" className="text-sm font-medium">
                        Term Duration (Weeks)
                      </Label>
                      <span className="text-xs font-mono font-medium text-foreground">
                        {termWeeks} weeks scheduled
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9 shrink-0"
                        onClick={() => setTermWeeks((prev) => Math.max(1, Number(prev) - 1))}
                        disabled={Number(termWeeks) <= 1}
                      >
                        <Minus className="size-4" />
                      </Button>

                      <Input
                        id="term-weeks"
                        type="number"
                        min={1}
                        max={52}
                        value={termWeeks}
                        onChange={(e) => setTermWeeks(Number(e.target.value))}
                        className="h-9 text-center font-semibold text-foreground tabular-nums"
                      />

                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9 shrink-0"
                        onClick={() => setTermWeeks((prev) => Math.min(52, Number(prev) + 1))}
                        disabled={Number(termWeeks) >= 52}
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>

                    <p className="text-xs text-muted-foreground">
                      Calculates weekly ILO distribution, lecture/lab hour allotments, and automatic care-week insertion.
                    </p>
                  </div>

                  <Separator />

                  {/* Presets */}
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      <Sliders className="size-3.5 text-primary" />
                      <span>Term Duration Presets</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {TERM_PRESETS.map((preset) => {
                        const isSelected = Number(termWeeks) === preset.weeks;
                        return (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() => setTermWeeks(preset.weeks)}
                            className={cn(
                              "flex flex-col items-start p-3 rounded-lg border text-left transition-colors",
                              isSelected
                                ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary/20"
                                : "border-border bg-card/50 text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                            )}
                          >
                            <div className="flex items-center justify-between w-full">
                              <span className="text-xs font-semibold text-foreground">
                                {preset.name}
                              </span>
                              <Badge
                                variant={isSelected ? "default" : "secondary"}
                                className="text-xs px-1.5 py-0 h-4"
                              >
                                {preset.weeks}w
                              </Badge>
                            </div>
                            <span className="text-xs text-muted-foreground mt-1 line-clamp-1">
                              {preset.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </CardContent>

                <CardFooter className="flex items-center justify-between p-4 bg-muted/20 border-t border-border">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={!hasChanges || isPending}
                    onClick={handleDiscard}
                    className="gap-1.5 text-xs"
                  >
                    <RotateCcw className="size-3.5" />
                    <span>Discard Changes</span>
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    disabled={!hasChanges || isPending}
                    onClick={handleSave}
                    className="gap-1.5 text-xs px-4"
                  >
                    <Save className="size-3.5" />
                    <span>{isPending ? "Saving..." : "Save Settings"}</span>
                  </Button>
                </CardFooter>
              </Card>
            </div>

            {/* Live Impact & Preview Section */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              {/* Syllabus Schedule Impact Card */}
              <Card className="border-border shadow-xs">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-semibold">
                      Syllabus Schedule Impact
                    </CardTitle>
                    <Badge variant="outline" className="font-mono text-xs">
                      Live Computation
                    </Badge>
                  </div>
                  <CardDescription>
                    Visual simulation of how AI syllabus generation maps course weeks according to current parameters.
                  </CardDescription>
                </CardHeader>

                <CardContent className="flex flex-col gap-4">
                  {/* Key Metrics */}
                  <div className="grid grid-cols-3 gap-2 p-3 rounded-lg bg-muted/40 border border-border text-center">
                    <div>
                      <div className="text-xl font-bold text-foreground tabular-nums">
                        {termWeeks}
                      </div>
                      <div className="text-xs text-muted-foreground uppercase font-medium">
                        Total Weeks
                      </div>
                    </div>
                    <div>
                      <div className="text-xl font-bold text-foreground tabular-nums">
                        {Number(termWeeks) * 3}h
                      </div>
                      <div className="text-xs text-muted-foreground uppercase font-medium">
                        Lecture Hours
                      </div>
                    </div>
                    <div>
                      <div className="text-xl font-bold text-foreground tabular-nums">
                        {Number(termWeeks) * 3}h
                      </div>
                      <div className="text-xs text-muted-foreground uppercase font-medium">
                        Lab Hours
                      </div>
                    </div>
                  </div>

                  {/* Milestones timeline */}
                  <div className="flex flex-col gap-2.5 pt-1">
                    <span className="text-xs font-semibold text-foreground">
                      Estimated Exam & Milestone Distribution
                    </span>

                    <div className="relative pl-5 border-l-2 border-border space-y-3.5 text-xs">
                      {/* Week 1 */}
                      <div className="relative">
                        <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-primary ring-4 ring-background" />
                        <div className="flex items-baseline justify-between">
                          <span className="font-semibold text-foreground">Week 1</span>
                          <span className="text-xs text-muted-foreground">Orientation & Kickoff</span>
                        </div>
                        <p className="text-muted-foreground text-xs mt-0.5">
                          Course Orientation, Grading System, Vision/Mission integration, & Course Introduction.
                        </p>
                      </div>

                      {/* Instruction Weeks */}
                      {midtermExamWeek > 2 && (
                        <div className="relative">
                          <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-border ring-4 ring-background" />
                          <div className="flex items-baseline justify-between">
                            <span className="font-semibold text-foreground">
                              Weeks 2–{midtermExamWeek - 1}
                            </span>
                            <span className="text-xs text-muted-foreground">Pre-Midterm</span>
                          </div>
                          <p className="text-muted-foreground text-xs mt-0.5">
                            Foundational lectures, formative assessments, and introductory laboratory exercises.
                          </p>
                        </div>
                      )}

                      {/* Midterm Exam Week */}
                      <div className="relative">
                        <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-amber-500 ring-4 ring-background" />
                        <div className="flex items-baseline justify-between">
                          <span className="font-semibold text-amber-500">
                            Week {midtermExamWeek}
                          </span>
                          <Badge variant="outline" className="text-xs text-amber-500 border-amber-500/30 px-1.5 py-0 h-4">
                            Midterm Exam
                          </Badge>
                        </div>
                        <p className="text-muted-foreground text-xs mt-0.5">
                          Midterm examination period and summative evaluations on pre-midterm subject coverage.
                        </p>
                      </div>

                      {/* Midterm Care Week */}
                      <div className="relative">
                        <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-emerald-500 ring-4 ring-background" />
                        <div className="flex items-baseline justify-between">
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            Week {midtermCareWeek}
                          </span>
                          <Badge variant="outline" className="text-xs text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/5 px-1.5 py-0 h-4 font-medium">
                            Care Week · No Activities
                          </Badge>
                        </div>
                        <p className="text-muted-foreground text-xs mt-0.5">
                          Midterm Care Week. Strictly zero academic activities or scheduled assessments. Reserved for mental health break, student feedback, and consultations.
                        </p>
                      </div>

                      {/* Post-Midterm Instruction */}
                      {finalExamWeek > midtermCareWeek + 1 && (
                        <div className="relative">
                          <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-border ring-4 ring-background" />
                          <div className="flex items-baseline justify-between">
                            <span className="font-semibold text-foreground">
                              Weeks {midtermCareWeek + 1}–{finalExamWeek - 1}
                            </span>
                            <span className="text-xs text-muted-foreground">Post-Midterm</span>
                          </div>
                          <p className="text-muted-foreground text-xs mt-0.5">
                            Advanced course specializations, applied laboratory projects, and comprehensive practicum.
                          </p>
                        </div>
                      )}

                      {/* Final Exam Week */}
                      <div className="relative">
                        <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-chart-2 ring-4 ring-background" />
                        <div className="flex items-baseline justify-between">
                          <span className="font-semibold text-chart-2">
                            Week {finalExamWeek}
                          </span>
                          <Badge variant="outline" className="text-xs text-chart-2 border-chart-2/30 px-1.5 py-0 h-4">
                            Final Exam
                          </Badge>
                        </div>
                        <p className="text-muted-foreground text-xs mt-0.5">
                          Final Examination period, practical defense, and comprehensive learning outcome evaluations.
                        </p>
                      </div>

                      {/* Post-Finals Care Week */}
                      <div className="relative">
                        <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-emerald-500 ring-4 ring-background" />
                        <div className="flex items-baseline justify-between">
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            Week {finalCareWeek}
                          </span>
                          <Badge variant="outline" className="text-xs text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/5 px-1.5 py-0 h-4 font-medium">
                            Care Week · No Activities
                          </Badge>
                        </div>
                        <p className="text-muted-foreground text-xs mt-0.5">
                          Post-Finals Care Week. Strictly zero class activities. Grade completion, student clearance, faculty deliberation, and term closing.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-primary/5 border border-primary/15 text-xs text-muted-foreground mt-2">
                    <Info className="size-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      Care Weeks contain zero assigned topics or assessments. The AI generator automatically distributes Intended Learning Outcomes (ILOs) strictly across instructional and examination periods.
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: AI & API Keys (Full configuration for Admin, safe view for Non-Admin) */}
        <TabsContent value="ai" className="m-0 focus-visible:outline-hidden">
          {isAdmin ? (
            aiConfig ? (
              <AiConfigForm config={aiConfig} />
            ) : (
              <Card className="border-border shadow-xs">
                <CardContent className="flex items-center justify-center p-8">
                  <p className="text-sm text-muted-foreground">
                    Unable to load AI configuration. Check server environment.
                  </p>
                </CardContent>
              </Card>
            )
          ) : (
            /* Safe view for Dean Staff / Program Chair (no secret keys or credentials exposed) */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="border-border shadow-xs">
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <Cpu className="size-4 text-primary" />
                    <CardTitle className="text-base font-semibold">Active AI Generation Engine</CardTitle>
                  </div>
                  <CardDescription>
                    Centralized language model powering automated syllabus drafts and topic alignment.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 text-sm">
                  <div className="flex items-center justify-between py-2 border-b border-border">
                    <span className="text-muted-foreground">Active Provider</span>
                    <span className="font-medium text-foreground capitalize">
                      {aiConfig?.provider || "Default Provider"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-border">
                    <span className="text-muted-foreground">Model Architecture</span>
                    <span className="font-mono text-xs text-foreground font-medium">
                      {aiConfig?.model || "Configured in Environment"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-border">
                    <span className="text-muted-foreground">Operational Status</span>
                    <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs">
                      Active & Available
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-muted-foreground">Credential Security</span>
                    <span className="text-xs text-muted-foreground italic">Managed centrally by IT Administrator</span>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border shadow-xs">
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="size-4 text-primary" />
                    <CardTitle className="text-base font-semibold">Institutional AI Policy</CardTitle>
                  </div>
                  <CardDescription>
                    How AI assistance works in the syllabus workflow.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 text-xs text-muted-foreground">
                  <p>
                    AI assistance helps draft syllabus sections and instructional
                    suggestions from the course information already defined by
                    faculty and program chairs.
                  </p>
                  <p>
                    Everything it produces is a starting point only. Faculty
                    members and Program Chairs review, edit, and approve every
                    section before final review and print approval.
                  </p>
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-muted/50 border border-border mt-1">
                    <Info className="size-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      To request token quota updates or adjustments to the underlying model provider, please contact the campus IT Administrator.
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* TAB 3: Governance & System Runtime */}
        <TabsContent value="governance" className="m-0 focus-visible:outline-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* System Runtime & Institution Environment info */}
            <Card className="border-border shadow-xs">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Server className="size-4 text-primary" />
                  <CardTitle className="text-base font-semibold">
                    Runtime Environment & Identity
                  </CardTitle>
                </div>
                <CardDescription>
                  Server runtime specifications and host institution profile.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 text-sm">
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Host Institution</span>
                  <span className="font-medium text-foreground">Camarines Sur Polytechnic Colleges</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Campus Location</span>
                  <span className="font-medium text-foreground">Nabua, Camarines Sur</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Application Build</span>
                  <span className="font-mono text-xs text-foreground">v0.1.0-production</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Database Engine</span>
                  <span className="font-medium text-foreground">PostgreSQL 18</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Authentication Protocol</span>
                  <span className="font-medium text-foreground">CSPC Email (Google OAuth)</span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-muted-foreground">Server Timezone</span>
                  <span className="font-mono text-xs text-foreground">Asia/Manila (PHT, UTC+8)</span>
                </div>
              </CardContent>
            </Card>

            {/* Maintenance & Reset Zone (Admins only) */}
            {isAdmin && (
              <Card className="border-border shadow-xs">
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <RotateCcw className="size-4 text-destructive" />
                    <CardTitle className="text-base font-semibold text-destructive">
                      Maintenance & Reset
                    </CardTitle>
                  </div>
                  <CardDescription>
                    Restore system parameters to official institution baselines.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 text-sm">
                  <p className="text-xs text-muted-foreground">
                    Resetting will restore the academic parameters to standard values (AY {years[1] ?? "2026-2027"}, 1st Semester, 18 Weeks). Existing submitted and approved syllabi will retain their original metadata.
                  </p>

                  <div className="pt-2">
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isPending}
                          className="text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive gap-1.5"
                        >
                          <RotateCcw className="size-3.5" />
                          <span>Reset to CHED Defaults</span>
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Reset Academic Settings?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will reset the active Academic Year to {years[1] ?? "2026-2027"}, Semester to &quot;1st Semester&quot;, and Term Length to 18 weeks. Existing syllabi will not be modified.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={handleResetToDefaults}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            Confirm Reset
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <AlertDialog open={archiveDialogOpen} onOpenChange={setArchiveDialogOpen}>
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
              <Label htmlFor="auto-archive-toggle" className="text-sm font-medium">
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
            <AlertDialogAction onClick={confirmArchiveDialog}>
              Save Settings
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
