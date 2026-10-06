import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

import { SubmissionDeadlineNotice } from "@/modules/settings/components/submission-deadline-notice";
import { getInstructorDashboard } from "@/modules/dashboard/data/get-instructor-dashboard";
import { InstructorDashboardAnimatedLayout } from "@/modules/dashboard/components/instructor-dashboard-animated-layout";
import { QuickActions } from "@/modules/dashboard/components/quick-actions";
import { SyllabiTabs } from "@/modules/dashboard/components/syllabi-tabs";
import { DashboardRetry } from "@/modules/dashboard/components/dashboard-retry";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { AlertCircleIcon } from "lucide-react";
import type { TabCounts } from "@/modules/dashboard/types";

export default async function InstructorDashboard() {
  const result = await getInstructorDashboard();
  const cards = result.ok ? result.data : [];

  if (!result.ok) {
    console.error("Failed to load instructor dashboard:", result.error);
  }

  const counts: TabCounts = {
    drafts: cards.filter((c) => c.status === "Draft").length,
    pending: cards.filter((c) => c.status === "Pending Review").length,
  };

  return (
    <AppPageShell>
      <SubmissionDeadlineNotice />
      {!result.ok ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load your dashboard</AlertTitle>
          <AlertDescription>
            <p>
              We couldn&apos;t load your recent syllabus activity. Your syllabi
              are safe. Try again.
            </p>
            <DashboardRetry />
          </AlertDescription>
        </Alert>
      ) : null}
      <InstructorDashboardAnimatedLayout
        quickActions={<QuickActions cards={cards} />}
        syllabiTabs={<SyllabiTabs cards={cards} counts={counts} />}
      />
    </AppPageShell>
  );
}
