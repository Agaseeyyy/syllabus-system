"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { getAnnotationDimension } from "@syllabus-system/shared";
import type { AnnotationDimensionConfig } from "@syllabus-system/shared";

import { useAnnotationDimensions } from "@/shared/components/forms/annotation-dimensions-context";
import { submitSyllabus } from "@/modules/syllabus/actions/submit-syllabus.action";
import { updateSyllabus } from "@/modules/syllabus/actions/update-syllabus.action";
import type { UseFormReturn } from "react-hook-form";
import type { SyllabusContents, SyllabusDraftFormValues } from "@/modules/syllabus/types/syllabus";

// Names come from the program's configured dimensions first, so a custom key
// reads as "DEI" instead of the raw slug; the built-ins are the fallback when a
// surface has no settings loaded.
function annotationLabels(keys: string[], dimensions?: AnnotationDimensionConfig[]): string {
  return keys
    .map((key) => dimensions?.find((dimension) => dimension.key === key)?.label ?? getAnnotationDimension(key)?.label ?? key)
    .join(", ");
}

export type SubmitConfirm = {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
};

export function useSubmitSyllabus(
  form: UseFormReturn<SyllabusDraftFormValues>,
  syllabusId: string,
  normalizeContents: (contents: SyllabusContents) => SyllabusContents,
  incompleteSections: string[] = [],
  requestSubmitConfirm?: (confirm: SubmitConfirm) => void,
) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const annotationDimensions = useAnnotationDimensions();

  async function performSubmit() {
    if (form.formState.isDirty) {
      const contents = normalizeContents(form.getValues().contents);
      const saveResult = await updateSyllabus(syllabusId, contents);
      if (!saveResult.ok) {
        toast.error(saveResult.error ?? "Could not save syllabus before submission. Try again.");
        return;
      }
      form.reset(form.getValues());
    }
    setIsSubmitting(true);
    const result = await submitSyllabus(syllabusId);
    setIsSubmitting(false);
    if (result.ok) {
      toast.success("Submitted syllabus for review.");
      // Advisory only: the submission already succeeded. The instructor can
      // dismiss this and keep editing in the ribbon whenever they want.
      const unmarked = result.annotationCoverage?.unmarked ?? [];
      if (result.annotationCoverage?.hasContent && unmarked.length > 0) {
        toast.warning("Syllabus submitted without annotation highlights", {
          description: `Unmarked dimensions: ${annotationLabels(unmarked, annotationDimensions)}. This does not block review. Use the Highlights buttons in the editor toolbar to mark related statements.`,
          duration: 12000,
        });
      }
      router.refresh();
    } else {
      toast.error(result.error ?? "Could not submit syllabus. Try again.");
    }
  }

  async function handleSubmit() {
    if (!requestSubmitConfirm) {
      if (incompleteSections.length > 0) {
        const listing = `${incompleteSections.slice(0, 5).join(", ")}${
          incompleteSections.length > 5 ? ` and ${incompleteSections.length - 5} more` : ""
        }`;
        toast.error(`These sections have empty fields: ${listing}. Fill them before you submit.`);
        return;
      }
      await performSubmit();
      return;
    }

    if (incompleteSections.length > 0) {
      const listing = `${incompleteSections.slice(0, 5).join(", ")}${
        incompleteSections.length > 5 ? ` and ${incompleteSections.length - 5} more` : ""
      }`;
      requestSubmitConfirm({
        title: "Submit with incomplete sections?",
        description:
          `These sections have empty fields: ${listing}. ` +
          "Some rows do not need content. For example, the template can have more indicator rows than the selected outcomes. " +
          "You can submit now. The reviewer can send the syllabus back if a required part is missing.",
        confirmLabel: "Submit Anyway",
        onConfirm: () => {
          void performSubmit();
        },
      });
      return;
    }

    requestSubmitConfirm({
      title: "Submit for review?",
      description: "This will send the syllabus to the reviewer.",
      confirmLabel: "Submit",
      onConfirm: () => {
        void performSubmit();
      },
    });
  }

  return { handleSubmit, isSubmitting };
}
