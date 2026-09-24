"use client";
import { useEffect, useState } from "react";
import { AlertCircle, FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

type DetectedCourse = { courseCode?: string; title?: string; units?: number };

type CourseSetupData = {
  templateId: string;
  contents: Record<string, unknown>;
  detectedCourse?: DetectedCourse;
};

// The "course not found" branch of the import dialog: the uploaded syllabus
// named a course with no matching DB record, so this form collects the course
// details and curriculum placement, creates the course, then commits the
// staged import against it. Owned state, two exit callbacks (cancel / created).
export function ImportCourseSetupForm({
  courseSetupData,
  onCancel,
  onCreated,
}: {
  courseSetupData: CourseSetupData;
  onCancel: () => void;
  onCreated: (id: string) => void;
}) {
  const [newCourseCode, setNewCourseCode] = useState("");
  const [newCourseTitle, setNewCourseTitle] = useState("");
  const [newCourseUnits, setNewCourseUnits] = useState(3);
  const [newCurriculumId, setNewCurriculumId] = useState("");
  const [newYearLevel, setNewYearLevel] = useState(1);
  const [newSemester, setNewSemester] = useState("1st Semester");
  const [curriculaList, setCurriculaList] = useState<{ id: string; name: string }[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Prefill from the detected course and load curricula once, on mount.
  useEffect(() => {
    const det = courseSetupData.detectedCourse || {};
    setNewCourseCode(det.courseCode || "");
    setNewCourseTitle(det.title || "");
    setNewCourseUnits(det.units || 3);
    let cancelled = false;
    fetch("/api/v1/curriculums")
      .then((res) => (res.ok ? res.json() : []))
      .then((currs) => {
        if (cancelled || !Array.isArray(currs) || currs.length === 0) return;
        setCurriculaList(currs);
        setNewCurriculumId(currs[0].id);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [courseSetupData]);

  const handleCommit = async () => {
    if (!newCourseCode.trim() || !newCourseTitle.trim() || !newCurriculumId) {
      setError("Enter the course code and title, and select a curriculum.");
      return;
    }
    setIsSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/v1/syllabus/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: courseSetupData.templateId,
          contents: courseSetupData.contents,
          newCourse: {
            courseCode: newCourseCode.trim(),
            title: newCourseTitle.trim(),
            units: Number(newCourseUnits) || 3,
            curriculumId: newCurriculumId,
            yearLevel: [Number(newYearLevel) || 1],
            semester: newSemester,
          },
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => res.statusText);
        let m = txt;
        try {
          const parsed = JSON.parse(txt);
          m = parsed.error || parsed.message || txt;
        } catch {}
        throw new Error(m);
      }
      const data = await res.json().catch(() => ({}));
      const row = (data?.resources ?? data) as Record<string, unknown>;
      const newId = (row?.id as string) || "";
      toast.success("Created course and imported syllabus draft.");
      onCreated(newId);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 py-2">
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
        <AlertCircle className="size-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div className="flex-1 space-y-1">
          <p className="font-semibold">Course not found in database</p>
          <p className="text-muted-foreground">
            The uploaded syllabus contains course details that do not match existing records. Verify the details and select a curriculum to create the course.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Course Code</Label>
          <Input
            value={newCourseCode}
            onChange={(e) => setNewCourseCode(e.target.value)}
            placeholder="e.g. IT 311"
            className="h-9 text-xs"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Credit Units</Label>
          <Input
            type="number"
            min={1}
            max={12}
            value={newCourseUnits}
            onChange={(e) => setNewCourseUnits(Number(e.target.value) || 3)}
            className="h-9 text-xs"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">Course Title</Label>
        <Input
          value={newCourseTitle}
          onChange={(e) => setNewCourseTitle(e.target.value)}
          placeholder="e.g. Web Development"
          className="h-9 text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">Curriculum</Label>
        <Select value={newCurriculumId} onValueChange={setNewCurriculumId}>
          <SelectTrigger className="w-full h-9 text-xs">
            <SelectValue placeholder="Select curriculum" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {curriculaList.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-xs">
                  {c.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Year Level</Label>
          <Select value={String(newYearLevel)} onValueChange={(v) => setNewYearLevel(Number(v))}>
            <SelectTrigger className="w-full h-9 text-xs">
              <SelectValue placeholder="Year level" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1" className="text-xs">1st Year</SelectItem>
              <SelectItem value="2" className="text-xs">2nd Year</SelectItem>
              <SelectItem value="3" className="text-xs">3rd Year</SelectItem>
              <SelectItem value="4" className="text-xs">4th Year</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Semester</Label>
          <Select value={newSemester} onValueChange={setNewSemester}>
            <SelectTrigger className="w-full h-9 text-xs">
              <SelectValue placeholder="Semester" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1st Semester" className="text-xs">1st Semester</SelectItem>
              <SelectItem value="2nd Semester" className="text-xs">2nd Semester</SelectItem>
              <SelectItem value="Summer" className="text-xs">Summer</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive flex items-center gap-2">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleCommit}
          disabled={isSubmitting}
          className="gap-1.5"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-3.5 animate-spin" />
              Creating and importing…
            </>
          ) : (
            <>
              <FileUp className="size-3.5" />
              Create Course and Import Syllabus
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
