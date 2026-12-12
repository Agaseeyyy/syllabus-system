"use client";

import { useEffect, useRef } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { getTopicContentField, readSdgMapping, sameSdgMappingContent, TOPIC_ROW_ID, TOPIC_SDG_IDS, TOPIC_SDG_MAPPING, COURSE_SDG_MAPPING } from "@syllabus-system/shared";
import { mapSdgContent } from "../actions/map-sdg-content.action";
import type { SyllabusDraftFormValues } from "../types/wizard";
import type { TemplateStructure } from "../types/syllabus";

export function useSemanticSdgMapping(id: string, structure: TemplateStructure | undefined,
  form: UseFormReturn<SyllabusDraftFormValues>, disabled: boolean) {
  const contents = useWatch({ control: form.control, name: "contents" });
  const lastAttempt = useRef("");
  const fields: { value: string; metadata: unknown }[] = (structure?.variables ?? []).filter(field => field.binding === "sdg_focus")
      .map(field => ({ value: String(contents?.[field.name] ?? ""), metadata: contents?.[COURSE_SDG_MAPPING] }));
    for (const loop of structure?.loops ?? []) {
      const field = getTopicContentField(loop);
      const rows = contents?.[loop.name];
      if (field && Array.isArray(rows)) for (const row of rows) fields.push({
        value: String(row[field.name] ?? ""), metadata: row[TOPIC_SDG_MAPPING],
      });
    }
    const pending = fields.filter(field => {
      const saved = readSdgMapping(field.metadata);
      return field.value.trim() && (!saved || !sameSdgMappingContent(saved.content, field.value));
    });
    const signature = JSON.stringify([id, pending.map(field => field.value)]);
  useEffect(() => {
    if (disabled || !structure || signature === JSON.stringify([id, []]) || signature === lastAttempt.current) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      lastAttempt.current = signature;
      const snapshot = structuredClone(form.getValues("contents"));
      const result = await mapSdgContent(id, snapshot);
      if (cancelled) return;
      if (!result.ok) { toast.message("SDG suggestions could not refresh; your saved draft is unaffected."); return; }
      for (const mapping of result.mappings) {
        const current = form.getValues("contents");
        if (mapping.rowIndex === undefined) {
          if (current[mapping.field] !== mapping.sourceText) continue;
          form.setValue(`contents.${COURSE_SDG_MAPPING}`, mapping.metadata, { shouldDirty: true });
        } else {
          const rows = current[mapping.section];
          const originals = snapshot[mapping.section];
          if (!Array.isArray(rows) || !Array.isArray(originals)) continue;
          const rowIndex = originals[mapping.rowIndex]?.[TOPIC_ROW_ID]
            ? rows.findIndex(row => row[TOPIC_ROW_ID] === originals[mapping.rowIndex!]?.[TOPIC_ROW_ID]) : mapping.rowIndex;
          if (rowIndex < 0 || rows[rowIndex]?.[mapping.field] !== mapping.sourceText) continue;
          const path = `contents.${mapping.section}.${rowIndex}` as const;
          form.setValue(`${path}.${mapping.field}`, mapping.content, { shouldDirty: true });
          form.setValue(`${path}.${TOPIC_SDG_IDS}`, JSON.stringify(mapping.ids), { shouldDirty: true });
          form.setValue(`${path}.${TOPIC_SDG_MAPPING}`, mapping.metadata, { shouldDirty: true });
        }
      }
      if (result.issues.length) toast.message(result.issues.join(" "));
    }, 1500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [signature, disabled, form, id, structure]);
}
