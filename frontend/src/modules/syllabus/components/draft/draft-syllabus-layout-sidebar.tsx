"use client";

import { useState } from "react";
import { BotIcon } from "lucide-react";

import { AICopilotPanel } from "@/modules/syllabus/components/ai-copilot/ai-copilot-panel";
import { Button } from "@/shared/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/shared/components/ui/sheet";

export type CopilotSidebarProps = React.ComponentProps<typeof AICopilotPanel>;

export function DraftSyllabusMobileAssistantTrigger(
  copilotProps: CopilotSidebarProps,
) {
  const [open, setOpen] = useState(false);
  const { onViewSelectedBookTarget } = copilotProps;
  return (
    <div className="xl:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="shrink-0">
            <BotIcon data-icon="inline-start" />
            Assistant
          </Button>
        </SheetTrigger>
        <SheetContent
          side="right"
          className="flex w-full flex-col data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <AICopilotPanel
              {...copilotProps}
              onViewSelectedBookTarget={
                onViewSelectedBookTarget
                  ? (target) => {
                      setOpen(false);
                      onViewSelectedBookTarget(target);
                    }
                  : undefined
              }
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
