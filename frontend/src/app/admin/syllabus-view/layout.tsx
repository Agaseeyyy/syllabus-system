import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { AdminSidebar } from "@/shared/components/layouts/sidebar-admin";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function AdminSyllabusViewLayout({ children }: Props) {
  await requireUser([ROLES.ADMIN]);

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
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
