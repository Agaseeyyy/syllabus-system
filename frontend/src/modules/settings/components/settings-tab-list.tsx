"use client";

import type { LucideIcon } from "lucide-react";

import { TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

export type SettingsTab = {
  value: string;
  label: string;
  icon?: LucideIcon;
};

/**
 * The one settings tab strip. Admin, Dean Staff and Program Chair settings all
 * render this, so the strip keeps a single set of classes, icon treatment and
 * spacing instead of three copies drifting apart.
 */
export function SettingsTabList({ tabs }: { tabs: SettingsTab[] }) {
  return (
    <TabsList className="w-full justify-start overflow-x-auto overflow-y-hidden">
      {tabs.map(({ value, label, icon: Icon }) => (
        <TabsTrigger key={value} value={value}>
          {Icon ? <Icon className="size-4" /> : null}
          <span>{label}</span>
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
