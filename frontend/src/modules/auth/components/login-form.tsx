'use client';

import { useSearchParams } from 'next/navigation';
import { cn } from '@/shared/utils/utils';
import { Button } from '@/shared/components/ui/button';
import { Chrome } from 'lucide-react';
import { authClient } from '@/shared/lib/auth/auth-client';

export function LoginForm({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  const searchParams = useSearchParams();
  const redirectTarget = searchParams.get('redirect') || '/';

  async function handleGoogleLogin() {
    await authClient.signIn.social({
      provider: 'google',
      // Dynamic: routes to / which automatically dispatches to the correct role dashboard
      callbackURL: redirectTarget,
    });
  }

  return (
    <div
      className={cn(
        'relative flex min-h-svh w-full flex-col items-center justify-center p-6',
        className
      )}
      {...props}
    >
      <div className="absolute inset-0 z-0">
        <img
          src="/img/cspc.jpg"
          alt=""
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      </div>

      <div className="relative z-10 flex w-full max-w-sm flex-col items-center gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-white/10 backdrop-blur-sm ring-1 ring-white/20">
            <img
              src="/img/logo.png"
              alt="CSPC"
              className="size-8 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              Syllabus Manager
            </h1>
            <p className="text-sm text-white/60">
              Sign in with your CSPC account
            </p>
          </div>
        </div>

        <Button
          size="lg"
          onClick={handleGoogleLogin}
          className="w-full bg-white text-gray-900 shadow-lg hover:bg-white/90"
        >
          <Chrome className="mr-2 size-5" />
          Continue with Google
        </Button>

        <p className="text-center text-xs leading-relaxed text-white/40">
          By continuing, you agree to our{' '}
          <a
            href="https://cspc.edu.ph/policies-and-manuals/"
            target="_blank"
            className="underline underline-offset-2 hover:text-white/60"
          >
            Terms of Service
          </a>{' '}
          and{' '}
          <a
            href="https://cspc.edu.ph/governance/privacy-policy/"
            target="_blank"
            className="underline underline-offset-2 hover:text-white/60"
          >
            Privacy Policy
          </a>
          .
        </p>
      </div>
    </div>
  );
}
