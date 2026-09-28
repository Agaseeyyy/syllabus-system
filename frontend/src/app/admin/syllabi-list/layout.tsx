import { AdminSidebar } from "@/shared/components/layouts/sidebar-admin";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

// The create wizard and the editor are full-height, two-pane surfaces: they get
// their own inset with overflow hidden instead of the scrolling admin (main)
// shell, and the sidebar starts collapsed to icons so the panes keep the width.
export default function AdminSyllabiListLayout({ children }: Props) {
  return (
    <SidebarProvider
      defaultOpen={false}
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AdminSidebar variant="inset" />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
