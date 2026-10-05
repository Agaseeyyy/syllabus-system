"use client";

import { useState } from "react";
import Image from "next/image";
import { useSearchParams, useRouter } from "next/navigation";
import { cn } from "@/shared/utils/utils";
import { Button } from "@/shared/components/ui/button";
import { Loader2 } from "lucide-react";
import { authClient } from "@/shared/lib/auth/auth-client";
import { toast } from "sonner";

const DEV_TEST_ACCOUNTS = [
  { role: "INSTRUCTOR", label: "Instructor", email: "qa-instructor@cspc.edu.ph" },
  { role: "PC", label: "Program Chair", email: "qa-pc@cspc.edu.ph" },
  { role: "STAFF", label: "Dean Staff", email: "qa-staff@cspc.edu.ph" },
  { role: "ADMIN", label: "Admin", email: "qa-admin@cspc.edu.ph" },
];

export function LoginForm({ className, ...props }: React.ComponentProps<"div">) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const redirectTarget = searchParams.get("redirect") || "/";
  const [loadingRole, setLoadingRole] = useState<string | null>(null);

  const isDevLoginEnabled =
    process.env.NEXT_PUBLIC_ENABLE_DEV_LOGIN === "true" || process.env.NODE_ENV === "development";

  async function handleGoogleLogin() {
    setLoadingRole("google");
    try {
      await authClient.signIn.social({
        provider: "google",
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
        password: "QAPassword123!",
      });
      if (res.error) {
        toast.error(res.error.message || "Could not sign in. Try again.");
        setLoadingRole(null);
        return;
      }
      router.push(redirectTarget);
      router.refresh();
    } catch {
      toast.error("Could not sign in with test account. Try again.");
      setLoadingRole(null);
    }
  }

  return (
    <div
      className={cn(
        "relative flex min-h-svh w-full flex-col items-center justify-center p-6",
        className,
      )}
      {...props}
    >
      <div className="absolute inset-0 z-0">
        <Image src="/img/cspc.jpg" alt="" fill sizes="100vw" priority className="object-cover" />
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      </div>

      <div className="relative z-10 flex w-full max-w-sm flex-col items-center gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex items-center justify-center rounded-full bg-secondary-foreground/10 backdrop-blur-sm ring-1 ring-white/20">
            <Image
              src="/img/logo.png"
              alt="CSPC"
              width={50}
              height={50}
              className="object-contain"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              Syllabus Assitant Manager
            </h1>
            <p className="text-sm text-white/60">Sign in with your CSPC account.</p>
          </div>
        </div>

        <div className="flex w-full flex-col gap-3">
          <Button
            size="lg"
            variant="brand-white"
            disabled={loadingRole !== null}
            onClick={handleGoogleLogin}
            className="w-full"
          >
            {loadingRole === "google" ? (
              <Loader2 className="mr-2 size-5 animate-spin" />
            ) : (
              // Google SVG
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
                <path
                  fill="#fff"
                  d="M44.59 4.21a63.28 63.28 0 004.33 120.9 67.6 67.6 0 0032.36.35 57.13 57.13 0 0025.9-13.46 57.44 57.44 0 0016-26.26 74.33 74.33 0 001.61-33.58H65.27v24.69h34.47a29.72 29.72 0 01-12.66 19.52 36.16 36.16 0 01-13.93 5.5 41.29 41.29 0 01-15.1 0A37.16 37.16 0 0144 95.74a39.3 39.3 0 01-14.5-19.42 38.31 38.31 0 010-24.63 39.25 39.25 0 019.18-14.91A37.17 37.17 0 0176.13 27a34.28 34.28 0 0113.64 8q5.83-5.8 11.64-11.63c2-2.09 4.18-4.08 6.15-6.22A61.22 61.22 0 0087.2 4.59a64 64 0 00-42.61-.38z"
                />
                <path
                  fill="#e33629"
                  d="M44.59 4.21a64 64 0 0142.61.37 61.22 61.22 0 0120.35 12.62c-2 2.14-4.11 4.14-6.15 6.22Q95.58 29.23 89.77 35a34.28 34.28 0 00-13.64-8 37.17 37.17 0 00-37.46 9.74 39.25 39.25 0 00-9.18 14.91L8.76 35.6A63.53 63.53 0 0144.59 4.21z"
                />
                <path
                  fill="#f8bd00"
                  d="M3.26 51.5a62.93 62.93 0 015.5-15.9l20.73 16.09a38.31 38.31 0 000 24.63q-10.36 8-20.73 16.08a63.33 63.33 0 01-5.5-40.9z"
                />
                <path
                  fill="#587dbd"
                  d="M65.27 52.15h59.52a74.33 74.33 0 01-1.61 33.58 57.44 57.44 0 01-16 26.26c-6.69-5.22-13.41-10.4-20.1-15.62a29.72 29.72 0 0012.66-19.54H65.27c-.01-8.22 0-16.45 0-24.68z"
                />
                <path
                  fill="#319f43"
                  d="M8.75 92.4q10.37-8 20.73-16.08A39.3 39.3 0 0044 95.74a37.16 37.16 0 0014.08 6.08 41.29 41.29 0 0015.1 0 36.16 36.16 0 0013.93-5.5c6.69 5.22 13.41 10.4 20.1 15.62a57.13 57.13 0 01-25.9 13.47 67.6 67.6 0 01-32.36-.35 63 63 0 01-23-11.59A63.73 63.73 0 018.75 92.4z"
                />
              </svg>
            )}
            Sign in with Google Workspace
          </Button>

          {isDevLoginEnabled && (
            <div className="mt-2 flex flex-col gap-2">
              <div className="text-center text-xs font-medium uppercase tracking-wider text-white/40">
                Test Accounts (Development)
              </div>
              <div className="grid grid-cols-2 gap-2">
                {DEV_TEST_ACCOUNTS.map((acct) => (
                  <Button
                    key={acct.role}
                    type="button"
                    variant="on-dark"
                    size="sm"
                    disabled={loadingRole !== null}
                    onClick={() => handleQuickDevLogin(acct.email, acct.role)}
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
          By continuing, you agree to our{" "}
          <a
            href="https://cspc.edu.ph/policies-and-manuals/"
            target="_blank"
            className="underline underline-offset-2 hover:text-white/60"
          >
            Terms of Service
          </a>{" "}
          and{" "}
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
