"use client";

import type { ReactNode } from "react";
import { Highlighter, ListChecks, Signature } from "lucide-react";

import { Tabs, TabsContent } from "@/shared/components/ui/tabs";
import { SettingsContextRibbon } from "@/modules/settings/components/settings-context-ribbon";
import { SettingsTabList, type SettingsTab } from "@/modules/settings/components/settings-tab-list";

const TABS: SettingsTab[] = [
  { value: "standards", label: "Program Standards & Lists", icon: ListChecks },
  { value: "signatories", label: "Signatories & Outcomes", icon: Signature },
  { value: "highlights", label: "Content Highlights", icon: Highlighter },
];

type ProgramSettingsTabsProps = {
  academicYear: string;
  semester: string;
  termWeeks: number;
  standards: ReactNode;
  signatories: ReactNode;
  highlights: ReactNode;
};

/**
 * Program Chair settings use the same frame as Admin settings: the shell
 * header is the only title, then the context ribbon, then one horizontal tab
 * strip. Panels stay mounted so an unsaved edit survives a tab switch.
 */
export function ProgramSettingsTabs({
  academicYear,
  semester,
  termWeeks,
  standards,
  signatories,
  highlights,
}: ProgramSettingsTabsProps) {
  const panels: Record<string, ReactNode> = { standards, signatories, highlights };

  return (
    <div className="flex flex-col gap-6 w-full max-w-7xl mx-auto">
      <SettingsContextRibbon
        isAdmin={false}
        isProgramChair
        label="Program governance"
        academicYear={academicYear}
        semester={semester}
        termWeeks={termWeeks}
      />

      <Tabs defaultValue="standards">
        <SettingsTabList tabs={TABS} />
        {TABS.map((tab) => (
          <TabsContent
            key={tab.value}
            forceMount
            value={tab.value}
            className="mt-4 data-[state=inactive]:hidden"
          >
            {panels[tab.value]}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
