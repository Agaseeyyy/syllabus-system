"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";

import { SiasSyncPanel } from "@/modules/courses/components/sias-sync-panel";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";

export function SiasSyncDialog() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-9">
          <RefreshCw className="mr-2 size-4" /> Sync from SIAS
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-svh overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Sync from SIAS</DialogTitle>
          <DialogDescription>
            Preview the CCS subject load for one period. Only rows for your
            program are planned, and nothing is written until you apply.
          </DialogDescription>
        </DialogHeader>
        <SiasSyncPanel />
      </DialogContent>
    </Dialog>
  );
}
