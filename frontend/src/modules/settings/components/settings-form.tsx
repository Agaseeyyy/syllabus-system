"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Calendar,
  Clock,
  Layers,
  Building2,
  Sparkles,
  ShieldCheck,
  Save,
  RotateCcw,
  BookOpen,
  ChevronRight,
  Info,
  Sliders,
  Database,
  Cpu,
  Minus,
  Plus,
  ArrowRight,
  KeyRound,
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
import { Badge } from "@/shared/components/ui/badge";
import { Status, StatusIndicator, StatusLabel } from "@/shared/components/ui/status";
import { Separator } from "@/shared/components/ui/separator";
import { updateSettings } from "@/modules/settings/actions/update-settings.action";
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

const TERM_PRESETS = [
  {
    name: "Standard CHED Semester",
    weeks: 18,
    desc: "18 weeks · 1 midterm care week · Standard higher-ed term",
  },
  {
    name: "Extended Term",
    weeks: 19,
    desc: "19 weeks · 1 care week · Includes orientation & comprehensive finals",
  },
  {
    name: "Trimester Program",
    weeks: 14,
    desc: "14 weeks · Accelerated syllabus schedule",
  },
  {
    name: "Summer / Intensive",
    weeks: 6,
    desc: "6 weeks · Compressed lecture and laboratory periods",
  },
];

export function SettingsForm({
  settings,
  aiConfig,
  isAdmin = false,
  initialTab,
}: SettingsFormProps) {
  const validTabs = ["academic", "ai", "institution", "governance"];
  const defaultTab = initialTab && validTabs.includes(initialTab) ? initialTab : "academic";
  const [academicYear, setAcademicYear] = useState(settings.academicYear);
  const [semester, setSemester] = useState(settings.semester ?? "1st Semester");
  const [termWeeks, setTermWeeks] = useState(settings.termWeeks ?? 18);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const years = getDynamicAcademicYear().map((year) => year.full);
  const hasChanges =
    academicYear !== settings.academicYear ||
    semester !== (settings.semester ?? "1st Semester") ||
    Number(termWeeks) !== (settings.termWeeks ?? 18);

  const midtermWeek = Math.max(1, Math.round(Number(termWeeks) / 2));
  const finalWeek = Number(termWeeks);

  function handleDiscard() {
    setAcademicYear(settings.academicYear);
    setSemester(settings.semester ?? "1st Semester");
    setTermWeeks(settings.termWeeks ?? 18);
    toast.info("Unsaved modifications reverted");
  }

  function handleSave() {
    startTransition(async () => {
      const result = await updateSettings(
        academicYear,
        semester,
        Number(termWeeks),
      );
      if (result.ok) {
        toast.success("Settings saved successfully. Changes apply immediately.");
        router.refresh();
      } else {
        toast.error(result.error || "Failed to save settings");
      }
    });
  }

  function handleResetToDefaults() {
    startTransition(async () => {
      const defaultYear = years[1] ?? "2026-2027";
      const result = await updateSettings(defaultYear, "1st Semester", 18);
      if (result.ok) {
        setAcademicYear(defaultYear);
        setSemester("1st Semester");
        setTermWeeks(18);
        toast.success("Settings reset to standard CHED defaults");
        router.refresh();
      } else {
        toast.error(result.error || "Failed to reset settings");
      }
    });
  }

  return (
    <div className="flex flex-col gap-6 w-full max-w-7xl mx-auto">
      {/* Top Header & Context Ribbon */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Settings
            </h1>
            <Badge variant="outline" className="text-xs font-mono font-normal">
              {isAdmin ? "Admin Governance" : "Academic Management"}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Configure system-wide academic calendar parameters, syllabus drafting rules, and institutional profiles.
          </p>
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

          <Status variant="success" className="px-2 py-1">
            <StatusIndicator />
            <StatusLabel>Online</StatusLabel>
          </Status>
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
            value="institution"
            className="flex items-center gap-2 py-2 px-3 text-xs md:text-sm rounded-lg data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:shadow-xs"
          >
            <Building2 className="size-4" />
            <span>Institution Profile</span>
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
                                className="text-[10px] px-1.5 py-0 h-4"
                              >
                                {preset.weeks}w
                              </Badge>
                            </div>
                            <span className="text-[11px] text-muted-foreground mt-1 line-clamp-1">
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
                      <div className="text-[10px] text-muted-foreground uppercase font-medium">
                        Total Weeks
                      </div>
                    </div>
                    <div>
                      <div className="text-xl font-bold text-foreground tabular-nums">
                        {Number(termWeeks) * 3}h
                      </div>
                      <div className="text-[10px] text-muted-foreground uppercase font-medium">
                        Lecture Hours
                      </div>
                    </div>
                    <div>
                      <div className="text-xl font-bold text-foreground tabular-nums">
                        {Number(termWeeks) * 3}h
                      </div>
                      <div className="text-[10px] text-muted-foreground uppercase font-medium">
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
                          <span className="text-[10px] text-muted-foreground">Term Kickoff</span>
                        </div>
                        <p className="text-muted-foreground text-[11px] mt-0.5">
                          Course Orientation, Grading System, Vision/Mission integration, & PEO/PO alignment.
                        </p>
                      </div>

                      {/* Instruction Weeks */}
                      <div className="relative">
                        <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-border ring-4 ring-background" />
                        <div className="flex items-baseline justify-between">
                          <span className="font-semibold text-foreground">
                            Weeks 2–{Math.max(2, midtermWeek - 1)}
                          </span>
                          <span className="text-[10px] text-muted-foreground">Pre-Midterm</span>
                        </div>
                        <p className="text-muted-foreground text-[11px] mt-0.5">
                          Fundamental course topics, formative exercises, and preliminary laboratory exercises.
                        </p>
                      </div>

                      {/* Midterm Care Week */}
                      <div className="relative">
                        <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-amber-500 ring-4 ring-background" />
                        <div className="flex items-baseline justify-between">
                          <span className="font-semibold text-amber-500">
                            Week {midtermWeek}
                          </span>
                          <Badge variant="outline" className="text-[10px] text-amber-500 border-amber-500/30 px-1 py-0 h-4">
                            Midterm Exam
                          </Badge>
                        </div>
                        <p className="text-muted-foreground text-[11px] mt-0.5">
                          Midterm examination period and designated Care Week for student feedback and consolidation.
                        </p>
                      </div>

                      {/* Post-Midterm Instruction */}
                      {finalWeek > midtermWeek + 1 && (
                        <div className="relative">
                          <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-border ring-4 ring-background" />
                          <div className="flex items-baseline justify-between">
                            <span className="font-semibold text-foreground">
                              Weeks {midtermWeek + 1}–{Math.max(midtermWeek + 1, finalWeek - 1)}
                            </span>
                            <span className="text-[10px] text-muted-foreground">Post-Midterm</span>
                          </div>
                          <p className="text-muted-foreground text-[11px] mt-0.5">
                            Advanced specializations, applied projects, and comprehensive laboratory practicum.
                          </p>
                        </div>
                      )}

                      {/* Final Week */}
                      <div className="relative">
                        <div className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-chart-2 ring-4 ring-background" />
                        <div className="flex items-baseline justify-between">
                          <span className="font-semibold text-chart-2">
                            Week {finalWeek}
                          </span>
                          <Badge variant="outline" className="text-[10px] text-chart-2 border-chart-2/30 px-1 py-0 h-4">
                            Final Exam
                          </Badge>
                        </div>
                        <p className="text-muted-foreground text-[11px] mt-0.5">
                          Final Examination, portfolio evaluations, and final grade deliberation submission.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-primary/5 border border-primary/15 text-xs text-muted-foreground mt-2">
                    <Info className="size-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      The AI syllabus generator respects these boundaries and will distribute Intended Learning Outcomes (ILOs) proportionally across all {termWeeks} weeks.
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: Institution & Campus Profile */}
        <TabsContent value="institution" className="m-0 focus-visible:outline-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="border-border shadow-xs">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Building2 className="size-4 text-primary" />
                  <CardTitle className="text-base font-semibold">
                    Institutional Authority & Identity
                  </CardTitle>
                </div>
                <CardDescription>
                  Charter and collegiate details printed on official syllabi documentation.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 text-sm">
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Institution Name</span>
                  <span className="font-medium text-foreground">Camarines Sur Polytechnic Colleges</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Institutional Acronym</span>
                  <span className="font-semibold text-foreground font-mono">CSPC</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Campus Location</span>
                  <span className="font-medium text-foreground">Nabua, Camarines Sur (Main Campus)</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Governing Agency</span>
                  <span className="font-medium text-foreground">Commission on Higher Education (CHED)</span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-muted-foreground">Target Collegiate Unit</span>
                  <span className="font-medium text-foreground">College of Computer Studies (CCS)</span>
                </div>
              </CardContent>
            </Card>

            <Card className="border-border shadow-xs">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <BookOpen className="size-4 text-primary" />
                  <CardTitle className="text-base font-semibold">
                    Accreditation & Document Standards
                  </CardTitle>
                </div>
                <CardDescription>
                  Quality assurance and compliance frameworks configured in this instance.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 text-sm">
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Curriculum Standard</span>
                  <Badge variant="secondary">OBE Framework (CMO 25, s. 2015)</Badge>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Quality Management</span>
                  <span className="font-medium text-foreground">ISO 9001:2015 Certified</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Template Generation Engine</span>
                  <span className="font-medium text-foreground">CSPC Official Syllabus v2.4</span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-muted-foreground">Template Library</span>
                  <Link
                    href="/dean-staff/template-library"
                    className="text-xs text-primary hover:underline flex items-center gap-1 font-medium"
                  >
                    <span>Manage Templates</span>
                    <ChevronRight className="size-3" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: AI & API Keys (Full configuration for Admin, safe view for Non-Admin) */}
        <TabsContent value="ai" className="m-0 focus-visible:outline-hidden">
          {isAdmin ? (
            aiConfig ? (
              <div className="flex flex-col gap-6">
                <AiConfigForm config={aiConfig} />

                {/* Additional Admin Context: OBE & Book Sync Links */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                  <Card className="border-border shadow-xs">
                    <CardHeader>
                      <div className="flex items-center gap-2">
                        <Sparkles className="size-4 text-primary" />
                        <CardTitle className="text-base font-semibold">
                          OBE Outcome Mapping Rules
                        </CardTitle>
                      </div>
                      <CardDescription>
                        Outcome hierarchy enforced during AI draft generation.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-2.5 text-xs">
                      <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-card">
                        <span className="font-medium text-foreground">Program Educational Objectives (PEO)</span>
                        <Badge variant="outline">Institutional</Badge>
                      </div>
                      <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-card">
                        <span className="font-medium text-foreground">Program Outcomes (PO)</span>
                        <Badge variant="outline">CHED CMO 25</Badge>
                      </div>
                      <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-card">
                        <span className="font-medium text-foreground">Course Outcomes (CO)</span>
                        <Badge variant="outline">Subject Specific</Badge>
                      </div>
                      <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-card">
                        <span className="font-medium text-foreground">Intended Learning Outcomes (ILO)</span>
                        <Badge variant="outline">Weekly Granular</Badge>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-border shadow-xs">
                    <CardHeader>
                      <div className="flex items-center gap-2">
                        <Database className="size-4 text-primary" />
                        <CardTitle className="text-base font-semibold">
                          Bibliographic Reference Sync
                        </CardTitle>
                      </div>
                      <CardDescription>
                        Repository integrations feeding textbook suggestions.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3">
                      <Link
                        href="/admin/book-sync"
                        className="flex items-center justify-between p-3.5 rounded-lg border border-border bg-card hover:bg-muted/40 transition-colors group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                            <Database className="size-4" />
                          </div>
                          <div>
                            <div className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">
                              Book Sync Monitor
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Manage OpenAlex and Koha library sync jobs
                            </div>
                          </div>
                        </div>
                        <ArrowRight className="size-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                      </Link>
                    </CardContent>
                  </Card>
                </div>
              </div>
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
            <div className="flex flex-col gap-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card className="border-border shadow-xs">
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <Sparkles className="size-4 text-primary" />
                      <CardTitle className="text-base font-semibold">Active AI Generation Engine</CardTitle>
                    </div>
                    <CardDescription>
                      Centralized language model powering automated syllabus drafts and topic alignment.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4 text-sm">
                    <div className="flex items-center justify-between py-2 border-b border-border">
                      <span className="text-muted-foreground">Active Provider</span>
                      <span className="font-medium text-foreground capitalize">{aiConfig?.provider || "DeepSeek"}</span>
                    </div>
                    <div className="flex items-center justify-between py-2 border-b border-border">
                      <span className="text-muted-foreground">Model Architecture</span>
                      <span className="font-mono text-xs text-foreground font-medium">{aiConfig?.model || "deepseek-chat"}</span>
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
                      Compliance guidelines for generative curriculum assistance.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 text-xs text-muted-foreground">
                    <p>
                      AI assistance in the CSPC Syllabus System serves as an accelerator for faculty, generating drafted Intended Learning Outcomes (ILOs), care week suggestions, and teaching methodologies aligned with CMO 25, s. 2015.
                    </p>
                    <p>
                      Faculty members and Program Chairs retain authoritative editorial oversight to approve, revise, or override any generated section before final review and print approval.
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

              {/* OBE outcome hierarchy */}
              <Card className="border-border shadow-xs">
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <BookOpen className="size-4 text-primary" />
                    <CardTitle className="text-base font-semibold">
                      OBE Alignment Hierarchy
                    </CardTitle>
                  </div>
                  <CardDescription>
                    Cascading outcome structure enforced during draft creation.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg border border-border bg-card flex flex-col gap-1">
                    <div className="font-bold text-primary font-mono text-xs">Level 1</div>
                    <div className="font-semibold text-foreground">PEO</div>
                    <div className="text-muted-foreground text-[11px]">Program Educational Objectives (3–5 years post graduation).</div>
                  </div>
                  <div className="p-3 rounded-lg border border-border bg-card flex flex-col gap-1">
                    <div className="font-bold text-primary font-mono text-xs">Level 2</div>
                    <div className="font-semibold text-foreground">PO</div>
                    <div className="text-muted-foreground text-[11px]">Program Outcomes mandated by CHED memorandum orders.</div>
                  </div>
                  <div className="p-3 rounded-lg border border-border bg-card flex flex-col gap-1">
                    <div className="font-bold text-primary font-mono text-xs">Level 3</div>
                    <div className="font-semibold text-foreground">CO</div>
                    <div className="text-muted-foreground text-[11px]">Subject-specific masteries demonstrated upon completion.</div>
                  </div>
                  <div className="p-3 rounded-lg border border-border bg-card flex flex-col gap-1">
                    <div className="font-bold text-primary font-mono text-xs">Level 4</div>
                    <div className="font-semibold text-foreground">ILO</div>
                    <div className="text-muted-foreground text-[11px]">Weekly granular skills mapped to assessment tasks.</div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* TAB 4: Governance & System Runtime */}
        <TabsContent value="governance" className="m-0 focus-visible:outline-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* System Runtime info */}
            <Card className="border-border shadow-xs">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-primary" />
                  <CardTitle className="text-base font-semibold">
                    Environment & Architecture
                  </CardTitle>
                </div>
                <CardDescription>
                  Active server runtime specifications and database configuration.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 text-sm">
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Application Build</span>
                  <span className="font-mono text-xs text-foreground">v0.1.0-production</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Database Engine</span>
                  <span className="font-medium text-foreground">PostgreSQL 16 (Prisma)</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-muted-foreground">Authentication Protocol</span>
                  <span className="font-medium text-foreground">Better Auth (Session Cookie)</span>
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
    </div>
  );
}
