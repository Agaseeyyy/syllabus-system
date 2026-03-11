import { QuickActions } from "./components/QuickActions";
import { SyllabiTabs } from "./components/SyllabiTabs";
import { SYLLABI_CARDS, TAB_COUNTS } from "./data";

export const metadata = {
  title: "Dashboard",
  description: "Overview of syllabus",
};

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function Page() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex flex-1 flex-col gap-2">
        <div className="flex flex-col gap-6 px-4 lg:px-6 md:py-6 mt-6">
          {/* Quick Actions */}
          <section className="flex flex-col gap-3">
            <h1 className="text-lg font-bold text-foreground">Quick Actions</h1>
            <QuickActions />
          </section>

          {/* Recent Syllabi — full width */}
          <section>
            <SyllabiTabs cards={SYLLABI_CARDS} counts={TAB_COUNTS} />
          </section>
        </div>
      </div>
    </div>
  );
}
