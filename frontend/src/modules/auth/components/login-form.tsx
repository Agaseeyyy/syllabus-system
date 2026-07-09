"use client";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import Image from "next/image";
import coverImage from "../../../../public/img/cspc.jpg";
import { IconAlertCircle, IconBrandGoogleFilled } from "@tabler/icons-react";
import { authClient } from "@/modules/auth/lib/auth-client";
import { AuthUser } from "@/modules/auth/types";
import { redirectByRole } from "@/lib/auth/role";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTopLoader } from "nextjs-toploader";
import { toast } from "sonner";

export function LoginForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const [error, setError] = useState<string | undefined>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const router = useRouter();

  const loader = useTopLoader();
  async function handleSubmit(e: React.SubmitEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    loader.start();

    const form = e.currentTarget as HTMLFormElement;
    const formData = new FormData(form);
    const email = formData.get("email") as string;
    const password = formData.get("password") as string;

    try {
      const response = await authClient.signIn.email({
        email: email,
        password: password,
      });

      if (response?.error) setError(response.error.message);
      else {
        const session = await authClient.getSession();
        const user = session.data?.user as AuthUser | undefined;
        if (user?.role) {
          router.push(redirectByRole(user.role));
        } else {
          router.push("/instructors/dashboard");
        }
        router.refresh();
      }
    } catch (error) {
      console.error(error);
    } finally {
      loader.done();
      setIsSubmitting(false);
    }
  }

  async function handleGoogleLogin() {
    try {
      const response = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/instructors/dashboard", // TODO: role-aware Google callback
      });

      console.log(response);
    } catch (error) {
      console.error(error);
    }
  }

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card className="overflow-hidden p-0">
        <CardContent className="grid p-0 md:grid-cols-2">
          <form onSubmit={handleSubmit} className="p-6 md:p-8">
            <FieldGroup>
              <div className="flex flex-col items-center gap-2 text-center">
                <h1 className="text-2xl font-bold">Welcome back</h1>
                <p className="text-balance text-muted-foreground">
                  Login to your account
                </p>
              </div>
              <Field>
                {error && (
                  <div className="flex items-center gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                    <IconAlertCircle className="size-4 shrink-0" />
                    <p className="font-medium">{error}</p>
                  </div>
                )}

                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  name="email"
                  type="email"
                  placeholder="m@example.com"
                  required
                />
              </Field>
              <Field>
                <div className="flex items-center">
                  <FieldLabel htmlFor="password">Password</FieldLabel>
                  <a
                    href="#"
                    className="ml-auto text-sm underline-offset-2 hover:underline"
                  >
                    Forgot your password?
                  </a>
                </div>
                <Input name="password" type="password" required />
              </Field>
              <Field>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? "Logging in..." : "Login"}
                </Button>
              </Field>
              <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">
                Or continue with
              </FieldSeparator>
              <Field>
                <Button
                  variant="outline"
                  type="button"
                  onClick={handleGoogleLogin}
                >
                  <IconBrandGoogleFilled className="size-4.5" />
                  Login with Google
                </Button>
              </Field>
              <FieldDescription className="text-center">
                Don&apos;t have an account?{" "}
                <Button
                  onClick={() => {
                    toast.error("Please use your CSPC Email to sign in!", {
                      position: "top-center",
                    });
                  }}
                  variant={"link"}
                  className="p-0"
                >
                  Sign up
                </Button>
              </FieldDescription>
            </FieldGroup>
          </form>
          <div className="relative hidden bg-muted md:block">
            <Image
              src={coverImage}
              alt="Image"
              className="absolute inset-0 h-full w-full object-cover dark:brightness-[0.9] animate-pulse"
            />
          </div>
        </CardContent>
      </Card>
      <FieldDescription className="px-6 text-center">
        By clicking continue, you agree to our{" "}
        <a href="https://cspc.edu.ph/policies-and-manuals/" target="_blank">
          Terms of Service
        </a>{" "}
        and{" "}
        <a
          href="https://cspc.edu.ph/governance/privacy-policy/"
          target="_blank"
        >
          Privacy Policy
        </a>
        .
      </FieldDescription>
    </div>
  );
}
