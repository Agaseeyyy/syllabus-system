import { LoginForm } from "@/components/login-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { authClient } from "@/lib/auth-client";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

export default async function LoginPage() {
  const session = await authClient.getSession();
  if (session?.data?.user) {
    return (
      <div className="flex min-h-svh w-full items-center justify-center p-6 md:p-10">
        <div className="w-full max-w-sm">
          <Card>
            <CardHeader>
              <CardTitle>You are already logged in</CardTitle>
              <CardDescription>
                You are already logged in to your account
              </CardDescription>
            </CardHeader>
            <CardContent className="space-x-2">
              <Button
                variant="outline"
                className="cursor-pointer"
                // onClick={}
              >
                Sign out
              </Button>
              <Link href="/instructors/dashboard" role="button">
                <Button className="cursor-pointer">
                  Go to Dashboard
                  <ArrowRight />
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center p-6 md:p-10 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-[#0f172a] to-[#020617] dark:from-[#1e293b] dark:via-[#0f172a] dark:to-[#020617] animate-in fade-in duration-1000">
      <div className="w-full max-w-sm md:max-w-4xl animate-in slide-in-from-bottom-8 fade-in duration-700 ease-out">
        <LoginForm />
      </div>
    </div>
  );
}
