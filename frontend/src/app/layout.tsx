import type { Metadata } from "next";
import "@aejkatappaja/phantom-ui/ssr.css";
import "./globals.css";
import NextTopLoader from "nextjs-toploader";
import { Toaster } from "@/shared/components/ui/sonner";
import { TooltipProvider } from "@/shared/components/ui/tooltip";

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
    <html lang="en" className="dark">
      <body className={`antialiased font-sans`}>
        <NextTopLoader
          showSpinner={true}
          initialPosition={0.08}
          shadow="0 0 10px #2563eb,0 0 5px #2563eb"
          height={2}
          color="#2563eb"
        />
        <Toaster richColors position="top-right" closeButton />
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
