import type { Metadata } from "next";
import { Suspense } from "react";
import "@aejkatappaja/phantom-ui/ssr.css";
import "./globals.css";
import NextTopLoader from "nextjs-toploader";
import { MotionConfig } from "motion/react";
import { PhantomUiInit } from "@/shared/components/phantom-ui-init";
import { ThemeProvider } from "@/shared/components/theme/theme-provider";
import { Toaster } from "@/shared/components/ui/sonner";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { NavRemountProvider } from "@/shared/components/nav-remount-provider";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: {
    default: "Syllabus Assistant Manager",
    template: "%s | SAM",
  },
  description: "Manage your syllabus with ease",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`antialiased font-sans`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <NextTopLoader
            showSpinner={true}
            initialPosition={0.08}
            shadow="0 0 10px var(--primary),0 0 5px var(--primary)"
            height={2}
            color="var(--primary)"
          />
          <Toaster richColors position="top-right" closeButton />
        <MotionConfig reducedMotion="user">
          <TooltipProvider>
            <Suspense fallback={null}>
              <NavRemountProvider>{children}</NavRemountProvider>
            </Suspense>
          </TooltipProvider>
        </MotionConfig>
        <PhantomUiInit />
        </ThemeProvider>
      </body>
    </html>
  );
}
