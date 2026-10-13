"use client";

import { useState, useTransition } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { commitImportCourseSelectionAction } from "@/modules/syllabus/actions/commit-import.action";

export type ImportCourseOption = {
  courseId: string;
  curriculumId: string;
  code: string;
  title: string;
  curriculumName: string;
  unavailableReason?: string | null;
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

export function ImportCourseSelectionForm({ courseSetupData, onCancel, onCreated }: {
  courseSetupData: {
    templateId: string;
    contents: Record<string, unknown>;
    detectedCourse?: { courseCode?: string; title?: string };
    availableCourses: ImportCourseOption[];
  };
  onCancel: () => void;
  onCreated: (result: { id: string }) => void;
}) {
  const importedTitle = courseSetupData.detectedCourse?.title?.trim() ?? "";
  const options = [...courseSetupData.availableCourses].sort((a, b) =>
    titleSimilarity(importedTitle, b.title) - titleSimilarity(importedTitle, a.title));
  const nearestAvailable = options.find(option => !option.unavailableReason);
  const [selectedPlacement, setSelectedPlacement] = useState(() =>
    importedTitle && nearestAvailable ? `${nearestAvailable.courseId}:${nearestAvailable.curriculumId}` : "");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const selected = options.find(option => `${option.courseId}:${option.curriculumId}` === selectedPlacement);

  function handleImport() {
    if (!selected || selected.unavailableReason) return;
    setError("");
    startTransition(async () => {
      const result = await commitImportCourseSelectionAction({
        templateId: courseSetupData.templateId, contents: courseSetupData.contents,
        courseId: selected.courseId, curriculumId: selected.curriculumId,
      });
      if (result.success) {
        toast.success("Imported syllabus draft.");
        onCreated(result.data);
      } else {
        setError(result.error);
        toast.error(result.error);
      }
    });
  }

  return <div className="space-y-4 py-2">
    <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 p-3.5 text-sm">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" />
      <div className="space-y-1">
        <p className="font-semibold">Select the current course</p>
        <p className="text-muted-foreground">The imported course code does not match a current course record. It may belong to an older curriculum.</p>
        <p>{[courseSetupData.detectedCourse?.courseCode, courseSetupData.detectedCourse?.title].filter(Boolean).join(" · ")}</p>
      </div>
    </div>
    {options.length > 0 && <div className="space-y-2">
      <Label htmlFor="import-existing-course">Assigned course ({options.length} placements)</Label>
      <Select value={selectedPlacement} onValueChange={setSelectedPlacement} disabled={isPending}>
        <SelectTrigger id="import-existing-course" className="w-full"><SelectValue placeholder="Select the course this syllabus belongs to" /></SelectTrigger>
        <SelectContent>{options.map(option => <SelectItem key={`${option.courseId}:${option.curriculumId}`} value={`${option.courseId}:${option.curriculumId}`} disabled={Boolean(option.unavailableReason)}>
          {option.code} · {option.title} · {option.curriculumName}
          {option.unavailableReason ? `: ${option.unavailableReason}` : importedTitle && option === nearestAvailable ? " (closest available title)" : ""}
        </SelectItem>)}</SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">Course code, units, contact hours, and prerequisites will use the selected database record.</p>
    </div>}
    <p className="text-sm text-muted-foreground">{options.length === 0 ? "No assigned courses are available for the current term. " : "If no course matches, cancel this import. "}Ask your Program Chair to update the course catalog or your teaching assignment.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>Cancel</Button>
      <Button type="button" onClick={handleImport} disabled={!selected || Boolean(selected.unavailableReason) || isPending}>
        {isPending && <Loader2 className="size-4 animate-spin" />}
        {isPending ? "Importing…" : "Import for selected course"}
      </Button>
    </div>
  </div>;
}
