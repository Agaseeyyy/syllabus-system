"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Highlighter, ListChecks, Signature } from "lucide-react";

import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { cn } from "@/shared/utils/utils";

const SECTIONS = [
  { id: "standards", label: "Standards & lists", icon: ListChecks },
  { id: "signatories", label: "Signatories and outcomes", icon: Signature },
  { id: "highlights", label: "Content highlights", icon: Highlighter },
] as const;

type SettingsSectionId = (typeof SECTIONS)[number]["id"];

type ProgramSettingsFrameProps = {
  standards: ReactNode;
  signatories: ReactNode;
  highlights: ReactNode;
};

/**
 * The page's only navigation level: a sticky rail of sections on wide screens,
 * a section picker below `lg`. Sections stay mounted so an unsaved edit in one
 * panel is never discarded by looking at another one.
 */
export function ProgramSettingsFrame({
  standards,
  signatories,
  highlights,
}: ProgramSettingsFrameProps) {
  const [active, setActive] = useState<SettingsSectionId>("standards");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const content: Record<SettingsSectionId, ReactNode> = {
    standards,
    signatories,
    highlights,
  };

  function focusSection(index: number) {
    const next = SECTIONS[index];
    if (!next) return;
    setActive(next.id);
    tabRefs.current[index]?.focus();
  }

  // Both axes are handled: the same list is a column on wide screens.
  function handleRailKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = SECTIONS.length - 1;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      focusSection(index === last ? 0 : index + 1);
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      event.preventDefault();
      focusSection(index === 0 ? last : index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusSection(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusSection(last);
    }
  }

  return (
    <div className="flex w-full flex-col lg:flex-row lg:items-start">
      <div className="mb-4 flex flex-col gap-2 lg:hidden">
        <Label htmlFor="settings-section">Section</Label>
        <Select
          value={active}
          onValueChange={(value) => setActive(value as SettingsSectionId)}
        >
          <SelectTrigger id="settings-section" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {SECTIONS.map((section) => (
                <SelectItem key={section.id} value={section.id}>
                  {section.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div
        role="tablist"
        aria-orientation="vertical"
        aria-label="Settings sections"
        className="mr-4 hidden w-64 shrink-0 flex-col gap-1 rounded-lg bg-muted p-1 lg:sticky lg:top-6 lg:flex"
      >
        {SECTIONS.map((section, index) => {
          const Icon = section.icon;
          const isActive = section.id === active;
          return (
            <button
              key={section.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`settings-tab-${section.id}`}
              aria-selected={isActive}
              aria-controls={`settings-panel-${section.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setActive(section.id)}
              onKeyDown={(event) => handleRailKeys(event, index)}
              className={cn(
                "flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm font-medium transition-all",
                "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                isActive
                  ? "bg-background text-foreground shadow-sm dark:bg-input/30"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0">{section.label}</span>
            </button>
          );
        })}
      </div>

      {SECTIONS.map((section) => (
        <div
          key={section.id}
          role="tabpanel"
          id={`settings-panel-${section.id}`}
          aria-labelledby={`settings-tab-${section.id}`}
          hidden={section.id !== active}
          className="min-w-0 flex-1"
        >
          {content[section.id]}
        </div>
      ))}
    </div>
  );
}
