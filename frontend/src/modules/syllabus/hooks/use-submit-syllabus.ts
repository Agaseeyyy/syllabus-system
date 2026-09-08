"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { submitSyllabus } from "@/modules/syllabus/actions/submit-syllabus.action";
import { updateSyllabus } from "@/modules/syllabus/actions/update-syllabus.action";
import type { UseFormReturn } from "react-hook-form";
import type { SyllabusContents, SyllabusDraftFormValues } from "@/modules/syllabus/types/syllabus";

export function useSubmitSyllabus(
  form: UseFormReturn<SyllabusDraftFormValues>,
  syllabusId: string,
  normalizeContents: (contents: SyllabusContents) => SyllabusContents,
  incompleteSections: string[] = [],
) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit() {
    if (incompleteSections.length > 0) {
      toast.error(
        `Finish these sections before submitting: ${incompleteSections.slice(0, 5).join(", ")}${
          incompleteSections.length > 5 ? ` and ${incompleteSections.length - 5} more` : ""
        }`,
      );
      return;
    }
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

  return { handleSubmit, isSubmitting };
}
