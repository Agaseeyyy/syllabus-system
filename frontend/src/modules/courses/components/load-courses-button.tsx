"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

import { runRpaSyncAction } from "@/modules/courses/actions/run-rpa-sync.action";
import { authClient } from "@/shared/lib/auth/auth-client";
import { ROLES } from "@/shared/constants/roles";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";

/**
 * The Program Chair's only SIAS control on the courses page: load the current
 * subject loads into the program courses. Admins can force manual course edits
 * to be overwritten through the confirmation dialog.
 */
export function LoadCoursesButton() {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const isAdmin = session?.user?.role === ROLES.ADMIN;
  const [open, setOpen] = useState(false);
  const [overwrite, setOverwrite] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run() {
    setMessage(null);
    setOpen(false);
    startTransition(async () => {
      const result = await runRpaSyncAction({
        overwriteManualCourses: isAdmin && overwrite,
      });
      setMessage(result.ok ? "Courses loaded." : result.error);
      if (result.ok) router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        onClick={() => (isAdmin ? setOpen(true) : run())}
        disabled={pending}
        className="h-9"
      >
        <RefreshCw className={pending ? "mr-2 size-4 animate-spin" : "mr-2 size-4"} />
        {pending ? "Loading courses…" : "Load Courses"}
      </Button>

      {message ? (
        <p className="text-sm text-muted-foreground">{message}</p>
      ) : null}

      {isAdmin ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Load courses from SIAS</DialogTitle>
              <DialogDescription>
                This replaces the course load for every program covered by the
                sync. Manual course edits are skipped.
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-center gap-2">
              <Checkbox
                id="load-courses-overwrite"
                checked={overwrite}
                onCheckedChange={(value) => setOverwrite(value === true)}
              />
              <Label htmlFor="load-courses-overwrite">
                Overwrite manual course edits for this run
              </Label>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={run}>Load Courses</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
