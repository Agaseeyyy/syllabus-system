"use client";

import type { Dispatch, SetStateAction } from "react";

import { Sheet, SheetContent, SheetTitle } from "@/shared/components/ui/sheet";
import { WorkspaceSidebar, type WorkspaceSectionItem } from "@/shared/components/workspace";

export function DraftSyllabusSectionsPanels({
  sections,
  activeSectionId,
  onSelectSection,
  statsText,
  isSidebarOpen,
  setIsSidebarOpen,
  isSidebarDocked,
  panelsMounted,
}: {
  sections: WorkspaceSectionItem[];
  activeSectionId: string;
  onSelectSection: (id: string) => void;
  statsText: string;
  isSidebarOpen: boolean;
  setIsSidebarOpen: Dispatch<SetStateAction<boolean>>;
  isSidebarDocked: boolean;
  panelsMounted: boolean;
}) {
  return (
    <>
      {isSidebarOpen && isSidebarDocked && (
        <WorkspaceSidebar
          sections={sections}
          activeSectionId={activeSectionId}
          onSelectSection={onSelectSection}
          title="Document Sections"
          statsText={statsText}
        />
      )}

      {!isSidebarDocked && panelsMounted && (
        <Sheet open={isSidebarOpen} onOpenChange={setIsSidebarOpen}>
          <SheetContent side="left" className="gap-0 p-0 data-[side=left]:w-72">
            <SheetTitle className="sr-only">Document Sections</SheetTitle>
            <WorkspaceSidebar
              className="h-full [&>div:first-child]:pr-12"
              sections={sections}
              activeSectionId={activeSectionId}
              onSelectSection={(id) => {
                onSelectSection(id);
                setIsSidebarOpen(false);
              }}
              title="Document Sections"
              statsText={statsText}
            />
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
