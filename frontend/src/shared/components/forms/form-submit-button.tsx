'use client';

import { useEffect } from 'react';
import { useFormStatus } from 'react-dom';
import { useTopLoader } from 'nextjs-toploader';
import { Button } from '@/shared/components/ui/button';
import { Spinner } from '@/shared/components/ui/spinner';

type FormSubmitButtonProps = React.ComponentProps<typeof Button> & {
  idleText: string;
  pendingText: string;
  icon?: React.ReactNode;
};

export function FormSubmitButton({
  idleText,
  pendingText,
  icon,
  disabled,
  onClick,
  type,
  ...props
}: FormSubmitButtonProps) {
  const { pending } = useFormStatus();
  const loader = useTopLoader();

  useEffect(() => {
    if (!pending) {
      loader.done();
    }
  }, [loader, pending]);

  return (
    <Button
      type={type ?? 'submit'}
      disabled={disabled || pending}
      onClick={(event) => {
        loader.start();
        onClick?.(event);
      }}
      {...props}
    >
      {pending ? (
        <>
          <Spinner className="size-4" />
          {pendingText}
        </>
      ) : (
        <>
          {icon}
          {idleText}
        </>
      )}
    </Button>
  );
}
