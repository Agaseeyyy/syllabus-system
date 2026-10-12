"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { publishTemplate } from "@/modules/templates/actions/publish-template.action";
import { FormSubmitButton } from "@/shared/components/forms/form-submit-button";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";

export function PublishTemplateButton({ templateId, disabled }: { templateId: string; disabled: boolean }) {
  const router = useRouter();
  const [state, action] = useActionState(publishTemplate.bind(null, templateId), undefined);
  useActionFeedback({
    state,
    successMessage: "Template published. Select it as the shared template in Settings.",
    errorMessage: "Could not publish this template.",
    onSuccess: () => router.refresh(),
  });

  return (
    <form action={action} title="Save configuration before publishing changes.">
      <FormSubmitButton
        idleText="Publish template"
        pendingText="Publishing..."
        icon={<CheckCircle2 data-icon="inline-start" />}
        disabled={disabled}
      />
    </form>
  );
}
