"use client";

import { useWatch, type UseFormReturn } from "react-hook-form";
import { COURSE_SDG_IDS, readSdgIds, getSdgRecommendationEvidence } from "@syllabus-system/shared";
import { requestSdgSuggestions } from "../../actions/sdg-suggestions.action";
import type { SyllabusDraft } from "../../types/syllabus";
import type { SyllabusDraftFormValues } from "../../types/wizard";
import { SdgRecommendations } from "../sdg-recommendations";

export function CourseSdgSuggestions({ syllabi, form, disabled, onReview }: {
  syllabi: SyllabusDraft;
  form: UseFormReturn<SyllabusDraftFormValues>;
  onReview: (ids: string[]) => void;
  disabled: boolean;
}) {
  const contents = useWatch({ control: form.control, name: "contents" });
  const catalog = syllabi.standardsContext?.choiceCatalogs.find(entry => entry.key === "sdg");
  const selected = readSdgIds(contents?.[COURSE_SDG_IDS]);
  const evidence = getSdgRecommendationEvidence(syllabi.template.structure, contents, syllabi.standardsContext?.courseDescription);
  if (!catalog || selected.length || disabled) return null;
  return <SdgRecommendations key={syllabi.id} options={catalog.options} selectedIds={selected}
    evidenceKey={JSON.stringify([syllabi.id, evidence.description, evidence.topics])} hasEvidence={evidence.hasEvidence}
    disabled={disabled} request={() => requestSdgSuggestions(syllabi.id, form.getValues("contents"))}
    onSelect={onReview} review />;
}
