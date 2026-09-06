'use client';

import { useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { cn } from '@/shared/utils/utils';
import { Button } from '@/shared/components/ui/button';
import { Chrome, Loader2 } from 'lucide-react';
import { authClient } from '@/shared/lib/auth/auth-client';
import { toast } from 'sonner';

const DEV_TEST_ACCOUNTS = [
  { role: 'INSTRUCTOR', label: 'Instructor', email: 'qa-instructor@cspc.edu.ph' },
  { role: 'PC', label: 'Program Chair', email: 'qa-pc@cspc.edu.ph' },
  { role: 'STAFF', label: 'Dean Staff', email: 'qa-staff@cspc.edu.ph' },
  { role: 'ADMIN', label: 'Admin', email: 'qa-admin@cspc.edu.ph' },
];

export function LoginForm({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const redirectTarget = searchParams.get('redirect') || '/';
  const [loadingRole, setLoadingRole] = useState<string | null>(null);

  const isDevLoginEnabled =
    process.env.NEXT_PUBLIC_ENABLE_DEV_LOGIN === 'true' ||
    process.env.NODE_ENV === 'development';

  async function handleGoogleLogin() {
    setLoadingRole('google');
    try {
      await authClient.signIn.social({
        provider: 'google',
        // Dynamic: routes to / which automatically dispatches to the correct role dashboard
        callbackURL: redirectTarget,
      });
    } catch {
      setLoadingRole(null);
    }
  }

  async function handleQuickDevLogin(email: string, role: string) {
    setLoadingRole(role);
    try {
      const res = await authClient.signIn.email({
        email,
        password: 'QAPassword123!',
      });
      if (res.error) {
        toast.error(res.error.message || 'Could not sign in. Try again.');
        setLoadingRole(null);
        return;
      }
      router.push(redirectTarget);
      router.refresh();
    } catch {
      toast.error('Could not sign in with test account. Try again.');
      setLoadingRole(null);
    }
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
              Sign in with your CSPC account.
            </p>
          </div>
        </div>

        <div className="flex w-full flex-col gap-3">
          <Button
            size="lg"
            disabled={loadingRole !== null}
            onClick={handleGoogleLogin}
            className="w-full bg-white text-gray-900 shadow-lg hover:bg-white/90"
          >
            {loadingRole === 'google' ? (
              <Loader2 className="mr-2 size-5 animate-spin" />
            ) : (
              <Chrome className="mr-2 size-5" />
            )}
            Sign in with Google
          </Button>

          {isDevLoginEnabled && (
            <div className="mt-2 flex flex-col gap-2">
              <div className="text-center text-[11px] font-medium uppercase tracking-wider text-white/40">
                Test Accounts (Development)
              </div>
              <div className="grid grid-cols-2 gap-2">
                {DEV_TEST_ACCOUNTS.map((acct) => (
                  <Button
                    key={acct.role}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loadingRole !== null}
                    onClick={() => handleQuickDevLogin(acct.email, acct.role)}
                    className="border-white/20 bg-white/10 text-xs text-white hover:bg-white/20 hover:text-white"
                  >
                    {loadingRole === acct.role ? (
                      <Loader2 className="mr-1.5 size-3 animate-spin" />
                    ) : null}
                    {acct.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>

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
