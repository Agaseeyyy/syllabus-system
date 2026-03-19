import { z } from "zod";
import { formatDistanceToNowStrict } from "date-fns";
import { QuickActions } from "./components/QuickActions";
import { SyllabiTabs } from "./components/SyllabiTabs";
import { DashboardAnimatedLayout } from "./components/DashboardAnimatedLayout";
import type { SyllabiCard, TabCounts } from "./types";

export const metadata = {
  title: "Dashboard",
  description: "Overview of syllabus",
};

export const dynamic = "force-dynamic";

const dashboardItemSchema = z.object({
  id: z.string(),
  status: z.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]),
  updatedAt: z.string(),
  courses: z.object({
    courseCode: z.string(),
    title: z.string(),
  }),
});

const dashboardSchema = z.array(dashboardItemSchema);
type DashboardItem = z.infer<typeof dashboardItemSchema>;

function toUiStatus(status: DashboardItem["status"]): SyllabiCard["status"] {
  const map: Record<DashboardItem["status"], SyllabiCard["status"]> = {
    DRAFT: "Draft",
    PENDING: "Pending Review",
    REVISION: "Revision Needed",
    APPROVED: "Approved",
  };
  return map[status];
}

function completionFallback(status: DashboardItem["status"]) {
  if (status === "APPROVED") return 100;
  if (status === "PENDING") return 90;
  if (status === "REVISION") return 65;
  return 40; // DRAFT
}

function colorFromStatus(
  status: DashboardItem["status"],
): SyllabiCard["color"] {
  const map: Record<DashboardItem["status"], SyllabiCard["color"]> = {
    DRAFT: "chart-1",
    PENDING: "chart-3",
    REVISION: "destructive",
    APPROVED: "chart-2",
  };
  return map[status];
}

function toCard(item: DashboardItem): SyllabiCard {
  return {
    id: item.id,
    courseCode: item.courses.courseCode,
    courseTitle: item.courses.title,
    updatedAt: `Updated ${formatDistanceToNowStrict(new Date(item.updatedAt), { addSuffix: true })}`,
    completion: completionFallback(item.status),
    status: toUiStatus(item.status),
    color: colorFromStatus(item.status),
  };
}

export default async function Page() {
  let cards: SyllabiCard[] = [];

  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/dashboard`,
      {
        cache: "no-store",
      },
    );

    if (!res.ok) throw new Error(`API error ${res.status}`);

    const json = await res.json();
    const parsed = dashboardSchema.safeParse(json);

    if (!parsed.success) {
      console.error(
        "Dashboard payload validation failed:",
        parsed.error.flatten(),
      );
    } else {
      cards = parsed.data.map(toCard);
    }
  } catch (err) {
    console.error(err);
  }

  const counts: TabCounts = {
    drafts: cards.filter((c) => c.status === "Draft").length,
    pending: cards.filter((c) => c.status === "Pending Review").length,
  };

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex flex-1 flex-col gap-2">
        <DashboardAnimatedLayout
          quickActions={<QuickActions cards={cards} />}
          syllabiTabs={<SyllabiTabs cards={cards} counts={counts} />}
        />
      </div>
    </div>
  );
}
