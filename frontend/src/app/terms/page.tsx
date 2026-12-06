import type { Metadata } from "next";

import { LegalPageShell } from "@/modules/legal/components/legal-page-shell";
import { termsDocument } from "@/modules/legal/terms";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms of Service for the Syllabus Assistant Manager (SAM) of Camarines Sur Polytechnic Colleges (CSPC): account responsibilities, acceptable use, syllabus content, AI-assisted features, and governing law.",
};

export default function TermsPage() {
  return <LegalPageShell document={termsDocument} />;
}
