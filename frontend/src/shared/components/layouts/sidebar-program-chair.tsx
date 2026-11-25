import { IconDashboard, IconClipboardList, IconUsers } from "@tabler/icons-react";
import { BookOpen, FolderKanban, LayoutTemplate, FileText, Settings } from "lucide-react";
import { AppSidebar } from "@/shared/components/layouts/app-sidebar";
import { SidebarWelcome } from "@/shared/components/navigation/sidebar-welcome";
import { ROLE_LABELS } from "@/shared/constants/roles";
import type { NavItem } from "@/shared/components/layouts/app-sidebar";

const navItems: NavItem[] = [
  { title: "Dashboard", url: "/program-chair/dashboard", icon: <IconDashboard /> },
  {
    title: "Syllabus",
    url: "/program-chair/syllabi-list",
    icon: <FileText />,
    subItems: [
      { title: "My syllabi", url: "/program-chair/syllabi-list?scope=mine", default: true },
      { title: "All syllabi", url: "/program-chair/syllabi-list?scope=all" },
      {
        title: "Create Syllabus",
        url: "/program-chair/syllabi-list/create-syllabus",
      },
    ],
  },
  { title: "Review Queue", url: "/program-chair/review-queue", icon: <IconClipboardList /> },
  { title: "Faculty", url: "/program-chair/faculty", icon: <IconUsers /> },
  { title: "Templates", url: "/program-chair/template-library", icon: <LayoutTemplate /> },
  {
    title: "Academics",
    url: "/program-chair/courses",
    icon: <BookOpen />,
    subItems: [
      { title: "Courses", url: "/program-chair/courses" },
      { title: "Curricula", url: "/program-chair/curricula" },
      { title: "SIAS Sync", url: "/program-chair/sias-sync" },
    ],
  },
  { title: "Repository", url: "/program-chair/repository", icon: <FolderKanban /> },
  { title: "Settings", url: "/program-chair/settings", icon: <Settings /> },
];

export function ProgramChairSidebar({
  pendingCount,
  ...props
}: Omit<React.ComponentProps<typeof AppSidebar>, "navItems"> & {
  pendingCount?: number;
}) {
  const items = navItems.map((item) =>
    item.title === "Review Queue" ? { ...item, badge: pendingCount } : item,
  );

  return (
    <AppSidebar
      navItems={items}
      brand={{ type: "image", src: "/img/logo.png", alt: "logo" }}
      brandName={<SidebarWelcome />}
      subtitle={ROLE_LABELS.PC}
      {...props}
    />
  );
}
