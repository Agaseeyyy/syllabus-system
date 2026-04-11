'use client';

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useTopLoader } from 'nextjs-toploader';

type ActionFeedbackState = {
  success?: boolean;
  errors?: string | Record<string, unknown>;
} | undefined;

type UseActionFeedbackOptions = {
  state: ActionFeedbackState;
  successMessage: string;
  errorMessage: string;
  onSuccess?: () => void;
  onSettled?: () => void;
};

export function useActionFeedback({
  state,
  successMessage,
  errorMessage,
  onSuccess,
  onSettled,
}: UseActionFeedbackOptions) {
  const loader = useTopLoader();
  const lastHandledState = useRef<ActionFeedbackState>(undefined);

  useEffect(() => {
    if (!state) return;
    if (state === lastHandledState.current) return;

    lastHandledState.current = state;
    loader.done();
    onSettled?.();

    if (state.success) {
      onSuccess?.();
      toast.success(successMessage, {
        closeButton: true,
        position: 'top-right',
      });
      return;
    }

    if (typeof state.errors === 'string') {
      toast.error(errorMessage, {
        closeButton: true,
        position: 'top-right',
        description: state.errors || 'Unknown error occurred.',
      });
    }
  }, [state, loader, onSettled, onSuccess, successMessage, errorMessage]);
}
