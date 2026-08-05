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
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSave() {
    startTransition(async () => {
      const result = await updateSettings(academicYear);
      if (result.ok) {
        toast.success("Settings saved successfully");
        router.refresh();
      } else {
        toast.error(result.error || "Failed to save settings");
      }
    });
  }

  const years = getDynamicAcademicYear().map((year) => year.full);
  const hasChanges = academicYear !== settings.academicYear;

  return (
    <Card className="w-full max-w-lg">
      <CardHeader>
        <CardTitle>Academic Settings</CardTitle>
        <CardDescription>
          Configure the current academic year. This value is used when creating
          new syllabi. Semester is determined by your curriculum assignment.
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

        <Button onClick={handleSave} disabled={isPending || !hasChanges} className="mt-2">
          {isPending ? "Saving..." : "Save Settings"}
        </Button>
      </CardContent>
    </Card>
  );
}
