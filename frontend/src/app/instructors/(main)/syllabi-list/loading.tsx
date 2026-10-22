import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { SyllabiListLoading } from "@/modules/syllabus/components/instructor-syllabus-list/syllabi-list-loading";

export default function SyllabiListRouteLoading() {
  return (
    <AppPageShell>
      <SyllabiListLoading />
    </AppPageShell>
  );
}
