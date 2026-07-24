"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Label } from "@/shared/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Separator } from "@/shared/components/ui/separator";
import { toast } from "sonner";
import { updateSettingsAction } from "@/modules/settings/actions/update-settings.action";
import type { Settings } from "@/modules/settings/data/get-settings";

const SEMESTERS = [
  { value: "1st Semester", label: "1st Semester" },
  { value: "2nd Semester", label: "2nd Semester" },
];

function getDynamicYears() {
  const now = new Date();
  const currentFullYear = now.getFullYear();
  const baseYear = now.getMonth() < 7 ? currentFullYear - 1 : currentFullYear;

  const generateYear = (start: number) => {
    const end = start + 1;
    return { full: `${start}-${end}`, label: `${start}-${end}` };
  };

  return [
    generateYear(baseYear - 1),
    generateYear(baseYear),
    generateYear(baseYear + 1),
  ];
}

interface SettingsFormProps {
  settings: Settings;
}

export function SettingsForm({ settings }: SettingsFormProps) {
  const [academicYear, setAcademicYear] = useState(settings.academicYear);
  const [semester, setSemester] = useState(settings.semester);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSave() {
    startTransition(async () => {
      const result = await updateSettingsAction(academicYear, semester);
      if (result.ok) {
        toast.success("Settings saved successfully");
        router.refresh();
      } else {
        toast.error(result.error || "Failed to save settings");
      }
    });
  }

  const years = getDynamicYears();
  const hasChanges =
    academicYear !== settings.academicYear || semester !== settings.semester;

  return (
    <Card className="w-full max-w-lg">
      <CardHeader>
        <CardTitle>Academic Settings</CardTitle>
        <CardDescription>
          Configure the current academic year and semester. These values are
          used when creating new syllabi.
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
                <SelectItem key={year.full} value={year.full}>
                  {year.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <Label htmlFor="semester">Current Semester</Label>
          <Select value={semester} onValueChange={setSemester}>
            <SelectTrigger id="semester">
              <SelectValue placeholder="Select semester" />
            </SelectTrigger>
            <SelectContent>
              {SEMESTERS.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button onClick={handleSave} disabled={isPending || !hasChanges} className="mt-2">
          {isPending ? "Saving..." : "Save Settings"}
        </Button>
      </CardContent>
    </Card>
  );
}
