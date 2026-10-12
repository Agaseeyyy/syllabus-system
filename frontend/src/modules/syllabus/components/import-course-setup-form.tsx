"use client";
import { useState, useTransition } from "react";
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
import { commitImportCourseSetupAction } from "@/modules/syllabus/actions/commit-import.action";
import type { CurriculumOption } from "@/modules/syllabus/types/curriculum";

type DetectedCourse = { courseCode?: string; title?: string; units?: number; lectureHours?: number; labHours?: number };

type CourseSetupData = {
  templateId: string;
  contents: Record<string, unknown>;
  detectedCourse?: DetectedCourse;
  suggestedCurriculumId?: string;
};

// The "course not found" branch of the import dialog: the uploaded syllabus
// named a course with no matching DB record, so this form collects the course
// details and curriculum placement, creates the course, then commits the
// staged import against it. Owned state, two exit callbacks (cancel / created).
// The curriculum picker is server-fetched data passed in as props.
export function ImportCourseSetupForm({
  courseSetupData,
  curricula,
  onCancel,
  onCreated,
}: {
  courseSetupData: CourseSetupData;
  curricula: CurriculumOption[];
  onCancel: () => void;
  onCreated: (result: { id: string; selectedProgramOutcomes?: { id: string; text: string }[] }) => void;
}) {
  const [newCourseCode, setNewCourseCode] = useState(courseSetupData.detectedCourse?.courseCode ?? "");
  const [newCourseTitle, setNewCourseTitle] = useState(courseSetupData.detectedCourse?.title ?? "");
  const [newCourseUnits, setNewCourseUnits] = useState(courseSetupData.detectedCourse?.units ?? 3);
  const [lectureHours, setLectureHours] = useState(courseSetupData.detectedCourse?.lectureHours ?? 0);
  const [labHours, setLabHours] = useState(courseSetupData.detectedCourse?.labHours ?? 0);
  const [newCurriculumId, setNewCurriculumId] = useState(() => curricula.some((curriculum) => curriculum.id === courseSetupData.suggestedCurriculumId) ? courseSetupData.suggestedCurriculumId! : curricula[0]?.id ?? "");
  const [newYearLevel, setNewYearLevel] = useState(1);
  const [newSemester, setNewSemester] = useState("1st Semester");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");

  const handleCommit = () => {
    if (!newCourseCode.trim() || !newCourseTitle.trim() || !newCurriculumId) {
      setError("Enter the course code and title, and select a curriculum.");
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const result = await commitImportCourseSetupAction({
          templateId: courseSetupData.templateId,
          contents: courseSetupData.contents,
          newCourse: {
            courseCode: newCourseCode.trim(),
            title: newCourseTitle.trim(),
            units: Number(newCourseUnits) || 3,
            curriculumId: newCurriculumId,
            yearLevel: [Number(newYearLevel) || 1],
            semester: newSemester,
            lectureHours,
            labHours,
          },
        });
        if (result.success) {
          toast.success("Created course and imported syllabus draft.");
          onCreated(result.data);
        } else {
          setError(result.error);
          toast.error(result.error);
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        toast.error(msg);
      }
    });
  };

  return (
    <div className="space-y-4 py-2">
      <div className="rounded-lg border border-warning/30 bg-warning/10 p-3.5 text-xs text-warning flex items-start gap-2.5">
        <AlertCircle className="size-4 shrink-0 mt-0.5 text-warning" />
        <div className="flex-1 space-y-1">
          <p className="font-semibold">Course not found in database</p>
          <p className="text-muted-foreground">
            The uploaded syllabus contains course details that do not match existing records. Verify the details and select a curriculum to create the course.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Course Code</Label>
          <Input
            value={newCourseCode}
            onChange={(e) => setNewCourseCode(e.target.value)}
            placeholder="e.g. IT 311"
            className="h-9"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Credit Units</Label>
          <Input
            type="number"
            min={1}
            max={12}
            value={newCourseUnits}
            onChange={(e) => setNewCourseUnits(Number(e.target.value) || 3)}
            className="h-9"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3"><div className="space-y-1.5"><Label htmlFor="import-lecture-hours">Lecture hours</Label><Input id="import-lecture-hours" type="number" min={0} value={lectureHours} onChange={(event) => setLectureHours(Number(event.target.value))} /></div><div className="space-y-1.5"><Label htmlFor="import-lab-hours">Laboratory hours</Label><Input id="import-lab-hours" type="number" min={0} value={labHours} onChange={(event) => setLabHours(Number(event.target.value))} /></div></div><p className="text-xs text-muted-foreground">{labHours > 0 ? "LAB grading: class standing 40%, examination 30%, project 30%." : "Non-LAB grading: class standing 50%, examination 30%, project 20%."}</p>
      <div className="space-y-1.5">
        <Label>Course Title</Label>
        <Input
          value={newCourseTitle}
          onChange={(e) => setNewCourseTitle(e.target.value)}
          placeholder="e.g. Web Development"
          className="h-9"
        />
      </div>

      <div className="space-y-1.5">
        <Label>Curriculum</Label>
        <Select value={newCurriculumId} onValueChange={setNewCurriculumId}>
          <SelectTrigger className="w-full h-9">
            <SelectValue placeholder="Select curriculum" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {curricula.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Year Level</Label>
          <Select value={String(newYearLevel)} onValueChange={(v) => setNewYearLevel(Number(v))}>
            <SelectTrigger className="w-full h-9">
              <SelectValue placeholder="Year level" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">1st Year</SelectItem>
              <SelectItem value="2">2nd Year</SelectItem>
              <SelectItem value="3">3rd Year</SelectItem>
              <SelectItem value="4">4th Year</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Semester</Label>
          <Select value={newSemester} onValueChange={setNewSemester}>
            <SelectTrigger className="w-full h-9">
              <SelectValue placeholder="Semester" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1st Semester">1st Semester</SelectItem>
              <SelectItem value="2nd Semester">2nd Semester</SelectItem>
              <SelectItem value="Summer">Summer</SelectItem>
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
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleCommit}
          disabled={isPending}
        >
          {isPending ? (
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
