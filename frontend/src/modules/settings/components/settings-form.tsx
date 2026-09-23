"use client";

import { useTransition, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Clock,
  Layers,
  KeyRound,
  RotateCcw,
  Save,
  ShieldCheck,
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
import { updateSettings } from "@/modules/settings/actions/update-settings.action";
import { getTermSyllabusCount } from "@/modules/settings/actions/get-term-syllabus-count.action";
import type { Settings } from "@/modules/settings/types/settings";
import { getDynamicAcademicYear } from "@/shared/utils/utils";
import { relativeTime } from "@/shared/utils/relative-time";
import { TermDurationControl } from "@/modules/settings/components/term-duration-control";
import { TermImpactPreview } from "@/modules/settings/components/term-impact-preview";

interface SettingsFormProps {
  settings: Settings;
  isAdmin?: boolean;
  initialTab?: string;
  /** Server-rendered AI tab, passed in so its markup stays out of this bundle. */
  aiPanel?: ReactNode;
  /** Server-rendered runtime disclosure for the governance tab. */
  runtimePanel?: ReactNode;
}

interface SavePayload {
  academicYear: string;
  semester: string;
  termWeeks: number;
  isReset: boolean;
}

const TAB_VALUES = ["academic", "ai", "governance"] as const;

export function SettingsForm({
  settings,
  isAdmin = false,
  initialTab,
  aiPanel,
  runtimePanel,
}: SettingsFormProps) {
  const defaultTab =
    initialTab && (TAB_VALUES as readonly string[]).includes(initialTab)
      ? initialTab
      : "academic";
  const [academicYear, setAcademicYear] = useState(settings.academicYear);
  const [semester, setSemester] = useState(settings.semester);
  const [termWeeks, setTermWeeks] = useState(settings.termWeeks);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
  const [includeArchive, setIncludeArchive] = useState(true);
  const [pendingArchiveCount, setPendingArchiveCount] = useState<number | null>(null);
  const [pendingSave, setPendingSave] = useState<SavePayload | null>(null);

  const years = getDynamicAcademicYear().map((year) => year.full);
  const defaultResetYear = years[1] ?? "2026-2027";
  const hasChanges =
    academicYear !== settings.academicYear ||
    semester !== settings.semester ||
    termWeeks !== settings.termWeeks;

  function handleDiscard() {
    setAcademicYear(settings.academicYear);
    setSemester(settings.semester);
    setTermWeeks(settings.termWeeks);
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
    requestSave({ academicYear, semester, termWeeks, isReset: false });
  }

  function handleResetToDefaults() {
    requestSave({
      academicYear: defaultResetYear,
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
      : `AY ${settings.academicYear} (${settings.semester})`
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

                  <TermDurationControl weeks={termWeeks} onChange={setTermWeeks} />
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
              <TermImpactPreview termWeeks={termWeeks} />
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: AI configuration (admin form, or the safe staff view) */}
        <TabsContent value="ai" className="m-0 focus-visible:outline-hidden">
          {aiPanel}
        </TabsContent>

        {/* TAB 3: Governance & System Runtime */}
        <TabsContent value="governance" className="m-0 focus-visible:outline-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {runtimePanel}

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
                    Resetting will restore the academic parameters to standard values (AY {defaultResetYear}, 1st Semester, 18 Weeks). Existing submitted and approved syllabi will retain their original metadata.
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
                            This will reset the active Academic Year to {defaultResetYear}, Semester to &quot;1st Semester&quot;, and Term Length to 18 weeks. Existing syllabi will not be modified.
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
