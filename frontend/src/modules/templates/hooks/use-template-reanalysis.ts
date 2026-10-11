"use client";

import { useCallback, useState } from "react";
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
  const [isDiffReviewed, setIsDiffReviewed] = useState(true);
  const [previousLockedSnapshot, setPreviousLockedSnapshot] =
    useState<LockedFieldsState | null>(null);

  const handleReanalyze = useCallback(async (
    prevStructure: TemplateStructure | null,
    prevLocked: LockedFieldsState,
  ) => {
    setIsReanalyzing(true);
    setDiffSummary(null);
    setIsDiffReviewed(true);
    try {
      const analyzeResult = await analyzeTemplateById(templateId);
      if (analyzeResult.success && analyzeResult.classification) {
        const newConfig = classificationToStructureWithDefaults(
          analyzeResult.classification as TemplateClassification,
          (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
        );
        newConfig.structure = { ...newConfig.structure, analysisPending: false };

        if (prevStructure) {
          const diff = compareStructures(prevStructure, newConfig.structure);
          setDiffSummary(diff);
          setIsDiffReviewed(false);
          setPreviousLockedSnapshot(prevLocked);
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
  }, [templateId]);

  return {
    isReanalyzing,
    reanalyzedConfig,
    configVersion,
    diffSummary,
    isDiffReviewed,
    previousLockedSnapshot,
    handleReanalyze,
    markDiffReviewed: () => setIsDiffReviewed(true),
  };
}
