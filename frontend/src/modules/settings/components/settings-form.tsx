"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Label } from "@/shared/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { toast } from "sonner";
import { updateSettings } from "@/modules/settings/actions/update-settings.action";
import type { Settings } from "@/modules/settings/types/settings";
import { getDynamicAcademicYear } from "@/shared/utils/utils";

interface SettingsFormProps {
  settings: Settings;
}

export function SettingsForm({ settings }: SettingsFormProps) {
  const [academicYear, setAcademicYear] = useState(settings.academicYear);
  const [semester, setSemester] = useState(settings.semester ?? "1st Semester");
  const [termWeeks, setTermWeeks] = useState(settings.termWeeks ?? 18);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSave() {
    startTransition(async () => {
      const result = await updateSettings(academicYear, semester, Number(termWeeks));
      if (result.ok) {
        toast.success("Settings saved successfully");
        router.refresh();
      } else {
        toast.error(result.error || "Failed to save settings");
      }
    });
  }

  const years = getDynamicAcademicYear().map((year) => year.full);
  const hasChanges =
    academicYear !== settings.academicYear ||
    semester !== (settings.semester ?? "1st Semester") ||
    Number(termWeeks) !== (settings.termWeeks ?? 18);

  return (
    <Card className="w-full max-w-lg">
      <CardHeader>
        <CardTitle>Academic Settings</CardTitle>
        <CardDescription>
          Configure the current academic year, semester, and term length. These
          values are used when creating new syllabi and when the AI generates
          syllabus drafts (week ranges and care weeks).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor="academic-year">Academic Year</Label>
          <Select value={academicYear} onValueChange={setAcademicYear}>
            <SelectTrigger id="academic-year">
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
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="semester">Semester</Label>
          <Select value={semester} onValueChange={setSemester}>
            <SelectTrigger id="semester">
              <SelectValue placeholder="Select semester" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1st Semester">1st Semester</SelectItem>
              <SelectItem value="2nd Semester">2nd Semester</SelectItem>
              <SelectItem value="Midterm">Midterm</SelectItem>
              <SelectItem value="Summer">Summer</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="term-weeks">Term Length (weeks)</Label>
          <input
            id="term-weeks"
            type="number"
            min={1}
            max={52}
            value={termWeeks}
            onChange={(e) => setTermWeeks(Number(e.target.value))}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
          />
          <p className="text-xs text-muted-foreground">
            Drives week ranges in AI-generated syllabi (e.g. Week 1–{termWeeks}, care
            weeks at midterm and final).
          </p>
        </div>

        <Button onClick={handleSave} disabled={isPending || !hasChanges} className="mt-2">
          {isPending ? "Saving..." : "Save Settings"}
        </Button>
      </CardContent>
    </Card>
  );
}
