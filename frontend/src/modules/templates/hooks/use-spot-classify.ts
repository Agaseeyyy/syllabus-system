"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { spotClassifyBlockAction } from "@/modules/templates/actions/spot-classify-block.action";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

/**
 * Per-field "auto-classify with AI" for a single block, shared by document
 * fields and tables. Sends the block's source id to the spot classifier and
 * applies the returned mode by reclassifying the field through the panel's
 * existing reclassify handlers. Tracks which block is in flight so the canvas
 * can disable the action while it runs.
 */
export function useSpotClassify({
  templateId,
  structure,
  reclassifyVariableToStatic,
  reclassifyVariableToLoop,
  reclassifyLoopToStatic,
  reclassifyLoopToVariable,
}: {
  templateId: string;
  structure: TemplateStructure;
  reclassifyVariableToStatic: (variableName: string) => void;
  reclassifyVariableToLoop: (variableName: string) => void;
  reclassifyLoopToStatic: (loopName: string) => void;
  reclassifyLoopToVariable: (loopName: string) => void;
}) {
  const [spotClassifyingBlockId, setSpotClassifyingBlockId] = useState<string | null>(null);

  const runSpotClassify = useCallback(
    async (
      blockId: string,
      {
        onMode,
        failureMessage,
        errorLogLabel,
        errorMessage,
      }: {
        onMode: (mode: "static" | "loop" | "variable", reason: string) => void;
        failureMessage: string;
        errorLogLabel: string;
        errorMessage: string;
      },
    ) => {
      setSpotClassifyingBlockId(blockId);
      try {
        const res = await spotClassifyBlockAction({ templateId, blockId });
        if (res.success && res.data) {
          onMode(res.data.mode, res.data.reason);
        } else {
          toast.error(res.errors?.api?.[0] || failureMessage);
        }
      } catch (err) {
        console.error(errorLogLabel, err);
        toast.error(errorMessage);
      } finally {
        setSpotClassifyingBlockId(null);
      }
    },
    [templateId],
  );

  const handleSpotClassifyVariable = useCallback(
    async (variableName: string) => {
      const variable = (structure.variables ?? []).find((v) => v.name === variableName);
      if (!variable) return;
      const blockId = (variable.source as { blockId?: string })?.blockId || variable.name;
      await runSpotClassify(blockId, {
        onMode: (mode, reason) => {
          if (mode === "static") {
            reclassifyVariableToStatic(variableName);
            toast.info(`AI detected as Static Boilerplate: ${reason}`);
          } else if (mode === "variable") {
            toast.info(`AI confirmed as Document Field: ${reason}`);
          } else if (mode === "loop") {
            reclassifyVariableToLoop(variableName);
            toast.info(`AI suggests Dynamic Table: ${reason}`);
          }
        },
        failureMessage: "Failed to analyze field with AI",
        errorLogLabel: "Spot classify variable error:",
        errorMessage: "An error occurred while analyzing field with AI",
      });
    },
    [structure.variables, runSpotClassify, reclassifyVariableToStatic, reclassifyVariableToLoop],
  );

  const handleSpotClassifyLoop = useCallback(
    async (loopName: string) => {
      const loop = (structure.loops ?? []).find((l) => l.name === loopName);
      if (!loop) return;
      const blockId = (loop.source as { tableBlockId?: string })?.tableBlockId || loop.name;
      await runSpotClassify(blockId, {
        onMode: (mode, reason) => {
          if (mode === "static") {
            reclassifyLoopToStatic(loopName);
            toast.info(`AI detected as Static Table: ${reason}`);
          } else if (mode === "variable") {
            reclassifyLoopToVariable(loopName);
            toast.info(`AI detected as Document Field: ${reason}`);
          } else if (mode === "loop") {
            toast.info(`AI confirmed as Dynamic Table: ${reason}`);
          }
        },
        failureMessage: "Failed to analyze table with AI",
        errorLogLabel: "Spot classify loop error:",
        errorMessage: "An error occurred while analyzing table with AI",
      });
    },
    [structure.loops, runSpotClassify, reclassifyLoopToStatic, reclassifyLoopToVariable],
  );

  return { spotClassifyingBlockId, handleSpotClassifyVariable, handleSpotClassifyLoop };
}
