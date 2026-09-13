"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { submitSyllabus } from "@/modules/syllabus/actions/submit-syllabus.action";
import { updateSyllabus } from "@/modules/syllabus/actions/update-syllabus.action";
import type { UseFormReturn } from "react-hook-form";
import type { SyllabusContents, SyllabusDraftFormValues } from "@/modules/syllabus/types/syllabus";

export type SubmitConfirm = {
  title: string;
  description: string;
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
      router.refresh();
    } else {
      toast.error(result.error ?? "Could not submit syllabus. Try again.");
    }
  }

  async function handleSubmit() {
    if (incompleteSections.length > 0) {
      const listing = `${incompleteSections.slice(0, 5).join(", ")}${
        incompleteSections.length > 5 ? ` and ${incompleteSections.length - 5} more` : ""
      }`;
      if (requestSubmitConfirm) {
        requestSubmitConfirm({
          title: "Submit with incomplete sections?",
          description: `These sections still have unfilled fields: ${listing}. Not every template row needs content (e.g. indicator rows beyond the selected outcomes). You can submit now — reviewers may send it back if something important is missing.`,
          onConfirm: () => {
            void performSubmit();
          },
        });
        return;
      }
      toast.error(`Finish these sections before submitting: ${listing}`);
      return;
    }
    await performSubmit();
  }

  return { handleSubmit, isSubmitting };
}
