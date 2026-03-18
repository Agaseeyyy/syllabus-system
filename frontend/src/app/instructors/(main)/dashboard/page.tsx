import { QuickActions } from "./components/QuickActions";
import { SyllabiTabs } from "./components/SyllabiTabs";
import { DashboardAnimatedLayout } from "./components/DashboardAnimatedLayout";
import { SYLLABI_CARDS, TAB_COUNTS } from "./data";

export const metadata = {
  title: "Dashboard",
  description: "Overview of syllabus",
};

// ─── Page ─────────────────────────────────────────────────────────────────────
// Stays a Server Component — animation is delegated to DashboardAnimatedLayout
// (client boundary) via explicit named props, avoiding RSC children iteration.

export default function Page() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex flex-1 flex-col gap-2">
        <DashboardAnimatedLayout
          quickActions={<QuickActions />}
          syllabiTabs={<SyllabiTabs cards={SYLLABI_CARDS} counts={TAB_COUNTS} />}
        />
      </div>
    </div>
  );
}
