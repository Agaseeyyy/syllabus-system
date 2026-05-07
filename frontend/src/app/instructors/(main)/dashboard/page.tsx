import { formatDistanceToNowStrict } from "date-fns";
import { QuickActions } from "./components/QuickActions";
import { SyllabiTabs } from "./components/SyllabiTabs";
import { DashboardAnimatedLayout } from "./components/DashboardAnimatedLayout";
import type { Syllabus, SyllabiCard, TabCounts } from "./types";
import { Metadata } from "next";
import { toUiSyllabusStatus } from "@/lib/utils";
import { AppPageShell } from "@/components/app-page-shell";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Overview of syllabus",
};

export const dynamic = "force-dynamic";

// TODO: Since the API doesn't return a completion percentage, we use a fallback based on status for now.
function completionFallback(status: Syllabus["status"]) {
  if (status === "APPROVED") return 100;
  if (status === "PENDING") return 90;
  if (status === "REVISION") return 65;
  return 40; // DRAFT
}

function colorFromStatus(status: Syllabus["status"]): SyllabiCard["color"] {
  const map: Record<Syllabus["status"], SyllabiCard["color"]> = {
    DRAFT: "chart-1",
    PENDING: "chart-3",
    REVISION: "destructive",
    APPROVED: "chart-2",
  };
  return map[status];
}

export default async function Page() {
  let cards: SyllabiCard[] = [];

  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard`,
      {
        cache: "no-store",
        headers: await headers(),
      },
    );

    if (!res.ok) throw new Error(`API error ${res.status}`);

    const json = await res.json();

    cards = json.map((item: Syllabus): SyllabiCard => {
      return {
        id: item.id,
        courseCode: item.courseCode,
        title: item.title,
        updatedAt: `Updated ${formatDistanceToNowStrict(new Date(item.updatedAt), { addSuffix: true })}`,
        completion: completionFallback(item.status),
        status: toUiSyllabusStatus(item.status),
        color: colorFromStatus(item.status),
      };
    });
  } catch (err) {
    console.error(err);
  }

  const counts: TabCounts = {
    drafts: cards.filter((c) => c.status === "Draft").length,
    pending: cards.filter((c) => c.status === "Pending Review").length,
  };

  return (
    <AppPageShell>
      <DashboardAnimatedLayout
        quickActions={<QuickActions cards={cards} />}
        syllabiTabs={<SyllabiTabs cards={cards} counts={counts} />}
      />
    </AppPageShell>
  );
}
