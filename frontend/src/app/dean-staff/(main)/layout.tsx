import { AppSidebarDeanStaff } from "@/shared/components/layouts/app-sidebar-dean-staff";
import { SiteHeader } from "@/shared/components/layouts/site-header";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default function DeanStaffLayout({ children }: Props) {
  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 18)",
        } as React.CSSProperties
      }
    >
      <AppSidebarDeanStaff variant="inset" />
      <SidebarInset>
        <SiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
