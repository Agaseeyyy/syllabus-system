"use client";

import { RotateCcw } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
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

type Props = {
  defaultResetYear: string;
  isPending: boolean;
  onReset: () => void;
};

export function SettingsMaintenanceCard({
  defaultResetYear,
  isPending,
  onReset,
}: Props) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <RotateCcw className="size-4 text-destructive" />
          <CardTitle>
            <span className="text-destructive">Maintenance & Reset</span>
          </CardTitle>
        </div>
        <CardDescription>
          Restore system parameters to official institution baselines.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4">
          <p className="text-xs text-muted-foreground">
            Resetting will restore the academic parameters to standard values (AY {defaultResetYear}, 1st Semester, 18 Weeks). Existing submitted and approved syllabi will retain their original metadata.
          </p>

          <div className="pt-2">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="soft-destructive"
                  size="sm"
                  disabled={isPending}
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
                    onClick={onReset}
                    variant="destructive"
                  >
                    Confirm Reset
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
