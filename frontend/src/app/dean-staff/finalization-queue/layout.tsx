import { AppSidebarDeanStaff } from "@/shared/components/layouts/app-sidebar-dean-staff";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

/**
 * Layout for the finalization workspace.
 * Mirrors the instructors/syllabi-list/layout.tsx pattern:
 *  – sidebar starts collapsed (defaultOpen={false}) so the workspace gets maximum space
 *  – no SiteHeader — the workspace renders its own top bar
 */
export default function ReviewWorkspaceLayout({ children }: Props) {
  return (
    <SidebarProvider defaultOpen={false}>
      <AppSidebarDeanStaff />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
