import { InstructorSidebar } from "@/shared/components/layouts/sidebar-instructor";
import { SiteHeader } from "@/shared/components/layouts/site-header";
import { ProfileDialogProvider } from "@/modules/profile/components/profile-dialog-provider";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default function InstructorLayout({ children }: Props) {
  return (
    <ProfileDialogProvider>
      <SidebarProvider
        style={
          {
            // "--sidebar-width": "calc(var(--spacing) * 72)",
            "--header-height": "calc(var(--spacing) * 12)",
          } as React.CSSProperties
        }
      >
        <InstructorSidebar variant="inset" />
        <SidebarInset>
          <SiteHeader />
          {children}
        </SidebarInset>
      </SidebarProvider>
    </ProfileDialogProvider>
  );
}
