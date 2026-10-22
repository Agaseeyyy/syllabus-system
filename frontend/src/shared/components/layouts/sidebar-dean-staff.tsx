import { ClipboardCheck, FolderKanban, LayoutDashboard, LayoutTemplate, Users } from "lucide-react";
import { AppSidebar } from "@/shared/components/layouts/app-sidebar";
import { DeanStaffSidebarFooter } from "@/shared/components/layouts/dean-staff-sidebar-footer";
import { SidebarWelcome } from "@/shared/components/navigation/sidebar-welcome";
import { ROLE_LABELS } from "@/shared/constants/roles";
import type { NavItem } from "@/shared/components/layouts/app-sidebar";

const navItems: NavItem[] = [
  { title: "Dashboard", url: "/dean-staff/dashboard", icon: <LayoutDashboard /> },
  { title: "Print Queue", url: "/dean-staff/print-queue", icon: <ClipboardCheck /> },
  { title: "Templates", url: "/dean-staff/template-library", icon: <LayoutTemplate /> },
  { title: "Faculty", url: "/dean-staff/faculty", icon: <Users /> },
  { title: "Repository", url: "/dean-staff/repository", icon: <FolderKanban /> },
];

export function DeanStaffSidebar({
  printQueueCount = 0,
  ...props
}: Omit<React.ComponentProps<typeof AppSidebar>, "navItems"> & {
  printQueueCount?: number;
}) {
  const items = navItems.map((item) =>
    item.title === "Print Queue" && printQueueCount > 0
      ? { ...item, badge: printQueueCount }
      : item,
  );

  return (
    <AppSidebar
      navItems={items}
      brand={{ type: "image", src: "/img/logo.png", alt: "logo" }}
      brandName={<SidebarWelcome />}
      subtitle={ROLE_LABELS.STAFF}
      footer={<DeanStaffSidebarFooter />}
      {...props}
    />
  );
}
