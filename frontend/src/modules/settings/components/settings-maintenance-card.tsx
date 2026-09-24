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
                  onClick={onReset}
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
  );
}
