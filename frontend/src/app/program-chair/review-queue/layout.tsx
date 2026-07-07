import { AppSidebarChair } from "@/shared/components/layouts/app-sidebar-chair";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

/**
 * Layout for the review workspace.
 * Mirrors the instructors/syllabi-list/layout.tsx pattern:
 *  – sidebar starts collapsed (defaultOpen={false}) so the workspace gets maximum space
 *  – no SiteHeader — the workspace renders its own top bar
 */
export default function ReviewWorkspaceLayout({ children }: Props) {
  return (
    <SidebarProvider defaultOpen={false}>
      <AppSidebarChair />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
