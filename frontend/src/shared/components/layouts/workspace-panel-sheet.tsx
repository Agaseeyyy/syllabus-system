"use client";

import type { ReactNode } from "react";
import { PanelLeftOpen } from "lucide-react";

import { cn } from "@/shared/utils/utils";
import { Button } from "@/shared/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/components/ui/sheet";

type WorkspacePanelSheetProps = {
  title: string;
  triggerAriaLabel: string;
  children: ReactNode;
  triggerClassName?: string;
  contentClassName?: string;
};

export function WorkspacePanelSheet({
  title,
  triggerAriaLabel,
  children,
  triggerClassName,
  contentClassName,
}: WorkspacePanelSheetProps) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn("shrink-0 md:hidden", triggerClassName)}
          aria-label={triggerAriaLabel}
        >
          <PanelLeftOpen />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className={cn("w-80 p-0", contentClassName)}>
        <SheetHeader className="sr-only">
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}
