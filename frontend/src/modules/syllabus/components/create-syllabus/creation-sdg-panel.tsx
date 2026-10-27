"use client";

import { useState } from "react";
import { COURSE_SDG_SELECTION } from "@syllabus-system/shared";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { ClickToEditField } from "../editor/click-to-edit-field";
import { SdgRecommendations } from "../sdg-recommendations";
import { StandardChoiceFields } from "./standard-choice-fields";
import type { SyllabusCreationContext } from "../../types/creation-context";
import type { SdgSuggestionResult } from "../../hooks/use-sdg-recommendations";

export function CreationSdgPanel({ catalogs, selections, onChange, courseDescription, onDescriptionChange, evidenceKey, hasEvidence, request, disabled }: {
  catalogs: SyllabusCreationContext["choiceCatalogs"];
  selections: Record<string, string[]>;
  onChange: (fieldName: string, ids: string[]) => void;
  courseDescription: string;
  onDescriptionChange: (value: string) => void;
  evidenceKey: string;
  hasEvidence: boolean;
  request: () => Promise<SdgSuggestionResult>;
  disabled: boolean;
}) {
  const selectedIds = selections[COURSE_SDG_SELECTION] ?? [];
  const [mode, setMode] = useState(selectedIds.length ? "manual" : "suggestions");
  const catalog = catalogs.find(catalog => catalog.key === "sdg");
  return (
    <section aria-label="Course SDG selection" className="flex min-h-96 flex-col gap-4 overflow-hidden lg:min-h-0">
      <div className="flex shrink-0 flex-col gap-2">
        <h2 className="text-sm font-semibold">Course SDGs — Required · {selectedIds.length} selected</h2>
        <p className="text-xs text-muted-foreground">Select at least one goal using SAM suggestions or the official catalog.</p>
      </div>
      <Tabs value={mode} onValueChange={setMode} className="min-h-0 flex-1">
        <TabsList aria-label="SDG selection method" className="w-full shrink-0">
          <TabsTrigger value="suggestions">Suggest SDGs</TabsTrigger>
          <TabsTrigger value="manual">Select manually</TabsTrigger>
        </TabsList>
        <TabsContent value="suggestions" forceMount hidden={mode !== "suggestions"} className="min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden">
          <ScrollArea className="h-full" aria-label="SDG suggestions and course description">
            <div className="flex flex-col gap-6 px-1 pb-4 pr-3">
              <div className="flex flex-col gap-2">
                <ClickToEditField label="Course description" defaultAlignment="left" value={courseDescription} onChange={onDescriptionChange} readOnly={disabled} placeholder="Add a course description for SAM recommendations…" />
                <p className="text-xs text-muted-foreground">Changes apply to this syllabus only, not the course catalog.</p>
                {courseDescription.length > 20000 && <p role="alert" className="text-xs text-destructive">Keep the course description within 20,000 characters.</p>}
              </div>
              {catalog && <SdgRecommendations options={catalog.options} selectedIds={selectedIds}
                evidenceKey={evidenceKey} hasEvidence={hasEvidence && courseDescription.length <= 20000}
                disabled={disabled || mode !== "suggestions"} request={request}
                onSelect={ids => onChange(COURSE_SDG_SELECTION, ids)} />}
            </div>
          </ScrollArea>
        </TabsContent>
        <TabsContent value="manual" forceMount hidden={mode !== "manual"} className="min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden">
          <ScrollArea className="h-full" aria-label="Manual SDG selection">
            <div className="px-1 pb-4 pr-3">
              <StandardChoiceFields catalogs={catalogs} selections={selections} onChange={onChange} disabled={disabled} />
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </section>
  );
}
