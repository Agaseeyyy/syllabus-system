"use client";

import { useState } from "react";
import { toast } from "sonner";
import { analyzeTemplateById } from "@/modules/templates/actions/analyze-template-by-id.action";
import { classificationToStructureWithDefaults } from "@/modules/templates/utils/classification/template-classification";
import { compareStructures, type StructureDiff } from "@/modules/templates/utils/structure-diff";
import type {
  TemplateClassification,
  TemplateSemanticStructure,
  LockedFieldsState,
} from "@/modules/templates/types/template-classification";
import type {
  TemplateConfiguration,
  TemplateStructure,
} from "@/modules/templates/types/template-structure";

export type LoadedTemplateConfiguration = TemplateConfiguration & {
  defaultFields: LockedFieldsState;
  classification: TemplateClassification | null;
  semanticStructure?: TemplateSemanticStructure | null;
};

/**
 * Drives the "re-analyze with AI" flow: re-runs the semantic classifier on a
 * template, diffs the fresh structure against the current one, and carries the
 * dean's existing field locks forward onto matching new fields so a re-analysis
 * never silently unlocks manual work. Owns the resulting override config, the
 * diff banner state, and the preview cache-busting version. The current panel
 * structure/locks are passed into `handleReanalyze` at click time so the hook
 * can be declared before the config panel it feeds.
 */
export function useTemplateReanalysis({ templateId }: { templateId: string }) {
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [reanalyzedConfig, setReanalyzedConfig] =
    useState<LoadedTemplateConfiguration | null>(null);
  const [configVersion, setConfigVersion] = useState(() => Date.now());
  const [diffSummary, setDiffSummary] = useState<StructureDiff | null>(null);
  const [previousLockedSnapshot, setPreviousLockedSnapshot] =
    useState<LockedFieldsState | null>(null);

  const handleReanalyze = async (
    prevStructure: TemplateStructure | null,
    prevLocked: LockedFieldsState,
  ) => {
    setIsReanalyzing(true);
    setDiffSummary(null);
    try {
      const analyzeResult = await analyzeTemplateById(templateId);
      if (analyzeResult.success && analyzeResult.classification) {
        const newConfig = classificationToStructureWithDefaults(
          analyzeResult.classification as TemplateClassification,
          (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
        );

        if (prevStructure) {
          const diff = compareStructures(prevStructure, newConfig.structure);
          setDiffSummary(diff);
          setPreviousLockedSnapshot(prevLocked);

          const prevVarsByName = new Map(
            (prevStructure.variables ?? []).map((v) => [v.name, v] as const),
          );
          const prevLoopsByName = new Map(
            (prevStructure.loops ?? []).map((l) => [l.name, l] as const),
          );

          const nextVars = (newConfig.structure.variables ?? []).map((v) => {
            const match = diff.matched.find(
              (m) => m.kind === "variable" && m.nextName === v.name,
            );
            if (match) {
              const prevV = prevVarsByName.get(match.prevName);
              if (prevV?.locked) return { ...v, locked: true };
            }
            return v;
          });
          const nextLoops = (newConfig.structure.loops ?? []).map((loop) => {
            const match = diff.matched.find(
              (m) => m.kind === "loop" && m.nextName === loop.name,
            );
            if (!match) return loop;
            const prevL = prevLoopsByName.get(match.prevName);
            if (!prevL) return loop;
            const prevFieldsByName = new Map(
              (prevL.fields ?? []).map((f) => [f.name, f] as const),
            );
            const nextFields = (loop.fields ?? []).map((f) => {
              const pf = prevFieldsByName.get(f.name);
              if (pf?.locked) return { ...f, locked: true };
              return f;
            });
            return { ...loop, fields: nextFields };
          });

          newConfig.structure = {
            ...newConfig.structure,
            variables: nextVars,
            loops: nextLoops,
          };
        }

        setReanalyzedConfig({
          ...newConfig,
          classification: analyzeResult.classification as TemplateClassification,
          semanticStructure: (analyzeResult.semanticStructure ??
            null) as TemplateSemanticStructure | null,
        });
        setConfigVersion(Date.now());
        toast.success("Template structure re-analyzed with AI!");
      } else {
        toast.error(
          analyzeResult.errors?.api?.[0] ||
            analyzeResult.errors?.network?.[0] ||
            "Failed to re-analyze template with AI",
        );
      }
    } catch (err) {
      console.error("Re-analyze error:", err);
      toast.error("An error occurred while re-analyzing template.");
    } finally {
      setIsReanalyzing(false);
    }
  };

  return {
    isReanalyzing,
    reanalyzedConfig,
    configVersion,
    diffSummary,
    previousLockedSnapshot,
    handleReanalyze,
    dismissDiff: () => setDiffSummary(null),
  };
}
