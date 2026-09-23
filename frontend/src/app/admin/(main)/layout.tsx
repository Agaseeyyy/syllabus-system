import { AdminSidebar } from "@/shared/components/layouts/sidebar-admin";
import { ConditionalSiteHeader } from "@/shared/components/layouts/conditional-site-header";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default function AdminLayout({ children }: Props) {
  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AdminSidebar variant="inset" />
      <SidebarInset className="overflow-x-hidden">
        <ConditionalSiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
