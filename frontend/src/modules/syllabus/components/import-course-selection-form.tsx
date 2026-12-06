"use client";

import { useState } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";

export type ImportCourseOption = {
  courseId: string;
  programId: string;
  code: string;
  title: string;
  programName: string;
  unavailableReason?: string | null;
};

export type ImportCourseDecisionData = {
  templateId?: string;
  detectedCourse?: {
    courseCode?: string;
    title?: string;
    units?: number;
    lectureHours?: number;
    labHours?: number;
  };
  selectedCourse?: {
    courseId?: string;
    programId?: string | null;
    courseCode?: string;
    title?: string;
  } | null;
  availableCourses: ImportCourseOption[];
  courseNotFound?: boolean;
  courseCodeMissing?: boolean;
  courseMismatch?: boolean;
  requiresCourseDecision?: boolean;
};

function titleSimilarity(first: string, second: string) {
  const normalize = (title: string) => title.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const source = normalize(first);
  const candidate = normalize(second);
  if (!source || !candidate) return 0;
  let previous = Array.from({ length: candidate.length + 1 }, (_, index) => index);
  for (let row = 1; row <= source.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= candidate.length; column += 1) {
      current[column] = Math.min(current[column - 1] + 1, previous[column] + 1,
        previous[column - 1] + Number(source[row - 1] !== candidate[column - 1]));
    }
    previous = current;
  }
  return 1 - previous[candidate.length] / Math.max(source.length, candidate.length);
}

// Decision panel shown before any content mapping runs. Confirming a course
// here calls back to the parent dialog, which re-runs the import with the
// chosen course/program; there are no mapped contents to commit at this point.
export function ImportCourseSelectionForm({ courseSetupData, onCancel, onChooseCourse, submissionError = "", isSubmitting = false }: {
  courseSetupData: ImportCourseDecisionData;
  onCancel: () => void;
  onChooseCourse: (choice: { courseId: string; programId: string }) => void;
  submissionError?: string;
  isSubmitting?: boolean;
}) {
  const importedTitle = courseSetupData.detectedCourse?.title?.trim() ?? "";
  const options = [...courseSetupData.availableCourses].sort((a, b) =>
    titleSimilarity(importedTitle, b.title) - titleSimilarity(importedTitle, a.title));
  const nearestAvailable = options.find(option => !option.unavailableReason);
  const [selectedPlacement, setSelectedPlacement] = useState(() =>
    importedTitle && nearestAvailable ? `${nearestAvailable.courseId}:${nearestAvailable.programId}` : "");
  const [showAnother, setShowAnother] = useState(false);
  const selected = options.find(option => `${option.courseId}:${option.programId}` === selectedPlacement);

  const isMismatch = Boolean(courseSetupData.courseMismatch);
  const isMissingCode = Boolean(courseSetupData.courseCodeMissing);
  const selectedCourse = courseSetupData.selectedCourse ?? null;
  const canContinueWithSelected = Boolean(selectedCourse?.courseId && selectedCourse?.programId);
  // Mismatch (and missing code with a complete selected course) keeps the
  // selected course explicit: the user either continues with it or picks
  // another from the dropdown. A missing code without a selected course
  // falls back to the dropdown directly.
  const usesSelectedChoice = isMismatch || (isMissingCode && canContinueWithSelected);
  const showDropdown = !usesSelectedChoice || showAnother;
  const detectedLabel = [courseSetupData.detectedCourse?.courseCode, courseSetupData.detectedCourse?.title].filter(Boolean).join(" · ");
  const selectedLabel = [selectedCourse?.courseCode, selectedCourse?.title].filter(Boolean).join(" · ");

  function handleChooseSelectedCourse() {
    if (!selected || selected.unavailableReason || isSubmitting) return;
    onChooseCourse({ courseId: selected.courseId, programId: selected.programId });
  }

  function handleContinueWithSelectedCourse() {
    if (!selectedCourse?.courseId || !selectedCourse.programId || isSubmitting) return;
    onChooseCourse({ courseId: selectedCourse.courseId, programId: selectedCourse.programId });
  }

  return <div className="min-w-0 space-y-4 py-2">
    <div className="flex min-w-0 items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 p-3.5 text-sm">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" />
      <div className="min-w-0 space-y-1 break-words">
        {isMismatch ? <>
          <p className="font-semibold">Course code mismatch</p>
          <p className="text-muted-foreground">The course code in this document does not match the selected course. Choose how to continue before the document is mapped.</p>
          <p><span className="font-medium">Document course:</span> {detectedLabel || "No readable course code"}</p>
          <p><span className="font-medium">Selected course:</span> {selectedLabel || "Not available"}</p>
        </> : isMissingCode ? <>
          <p className="font-semibold">Course code not found in document</p>
          <p className="text-muted-foreground">{usesSelectedChoice ? "No readable course code was found in the uploaded document. Continue with the selected course or choose another assigned course before mapping continues." : "No readable course code was found in the uploaded document. Select the assigned course this syllabus belongs to before mapping continues."}</p>
          {detectedLabel ? <p>{detectedLabel}</p> : null}
          {usesSelectedChoice ? <p><span className="font-medium">Selected course:</span> {selectedLabel || "Not available"}</p> : null}
        </> : <>
          <p className="font-semibold">Select the current course</p>
          <p className="text-muted-foreground">The imported course code does not match a current course record. It may belong to an older program.</p>
          <p>{detectedLabel}</p>
        </>}
      </div>
    </div>
    {showDropdown && options.length > 0 && <div className="min-w-0 space-y-2">
      <Label htmlFor="import-existing-course">Assigned course ({options.length} placements)</Label>
      <Select value={selectedPlacement} onValueChange={setSelectedPlacement} disabled={isSubmitting}>
        <SelectTrigger id="import-existing-course" className="w-full min-w-0"><SelectValue className="min-w-0" placeholder="Select the course this syllabus belongs to" /></SelectTrigger>
        <SelectContent>{options.map(option => <SelectItem key={`${option.courseId}:${option.programId}`} value={`${option.courseId}:${option.programId}`} disabled={Boolean(option.unavailableReason)}>
          {option.code} · {option.title} · {option.programName}
          {option.unavailableReason ? `: ${option.unavailableReason}` : importedTitle && option === nearestAvailable ? " (closest available title)" : ""}
        </SelectItem>)}</SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">Course code, units, contact hours, and prerequisites will use the selected database record. Mapping will run after you confirm.</p>
    </div>}
    {showDropdown && <p className="text-sm text-muted-foreground">{options.length === 0 ? "No assigned courses are available for the current term. " : "If no course matches, cancel this import. "}Ask your Program Chair to update the course catalog or your teaching assignment.</p>}
    {submissionError && <p role="alert" className="text-sm text-destructive">{submissionError}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>Cancel</Button>
      {usesSelectedChoice && !showAnother ? <>
        <Button type="button" variant="outline" onClick={() => setShowAnother(true)} disabled={isSubmitting}>Choose another</Button>
        <Button type="button" onClick={handleContinueWithSelectedCourse} disabled={!canContinueWithSelected || isSubmitting}>Continue with selected course</Button>
      </> : <Button type="button" onClick={handleChooseSelectedCourse} disabled={!selected || Boolean(selected.unavailableReason) || isSubmitting}>
        {usesSelectedChoice ? "Continue with chosen course" : "Import for selected course"}
      </Button>}
    </div>
  </div>;
}
