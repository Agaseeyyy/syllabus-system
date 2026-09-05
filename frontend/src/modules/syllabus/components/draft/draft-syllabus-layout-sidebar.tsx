"use client";

import { BotIcon } from "lucide-react";

import { AICopilotPanel } from "@/modules/syllabus/components/ai-copilot/ai-copilot-panel";
import { Button } from "@/shared/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/shared/components/ui/sheet";

export type CopilotSidebarProps = React.ComponentProps<typeof AICopilotPanel>;

export function DraftSyllabusLayoutSidebar(copilotProps: CopilotSidebarProps) {
  return (
    <aside className="hidden h-full w-96 shrink-0 border-l bg-sidebar xl:flex">
      <AICopilotPanel {...copilotProps} />
    </aside>
  );
}

export function DraftSyllabusMobileAssistantTrigger(
  copilotProps: CopilotSidebarProps,
) {
  return (
    <div className="xl:hidden">
      <Sheet>
        <SheetTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="shrink-0">
            <BotIcon data-icon="inline-start" />
            Assistant
          </Button>
        </SheetTrigger>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <AICopilotPanel {...copilotProps} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
