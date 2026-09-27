import { AdminSidebar } from "@/shared/components/layouts/sidebar-admin";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

// The create wizard is a full-height, two-pane surface: like the syllabus view
// route it gets its own inset with overflow hidden instead of the scrolling
// admin (main) shell.
export default function AdminCreateSyllabusLayout({ children }: Props) {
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
