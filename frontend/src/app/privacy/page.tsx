import type { Metadata } from "next";

import { LegalPageShell } from "@/modules/legal/components/legal-page-shell";
import { privacyDocument } from "@/modules/legal/privacy";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy for the Syllabus Assistant Manager (SAM) of Camarines Sur Polytechnic Colleges (CSPC): personal data collected, purposes and lawful bases under the Data Privacy Act, retention, security, and data subject rights.",
};

export default function PrivacyPage() {
  return <LegalPageShell document={privacyDocument} />;
}
