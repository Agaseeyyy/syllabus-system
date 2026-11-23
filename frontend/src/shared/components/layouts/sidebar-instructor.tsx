import { IconBook, IconChartBar, IconDashboard } from "@tabler/icons-react";
import { LayoutTemplateIcon, FolderKanban } from "lucide-react";
import { AppSidebar } from "@/shared/components/layouts/app-sidebar";
import { SidebarWelcome } from "@/shared/components/navigation/sidebar-welcome";
import { ROLE_LABELS } from "@/shared/constants/roles";
import type { NavItem } from "@/shared/components/layouts/app-sidebar";

const navItems: NavItem[] = [
  { title: "Dashboard", url: "/instructors/dashboard", icon: <IconDashboard /> },
  {
    title: "Syllabus",
    url: "/instructors/syllabi-list",
    icon: <IconChartBar />,
    subItems: [
      { title: "My syllabi", url: "/instructors/syllabi-list?scope=mine", default: true },
      { title: "All syllabi", url: "/instructors/syllabi-list?scope=all" },
      { title: "Create Syllabus", url: "/instructors/syllabi-list/create-syllabus" },
    ],
  },
  { title: "Templates", url: "/instructors/template-library", icon: <LayoutTemplateIcon /> },
  {
    title: "Academics",
    url: "/instructors/courses",
    icon: <IconBook />,
    subItems: [
      { title: "Courses", url: "/instructors/courses" },
    ],
  },
  { title: "Repository", url: "/instructors/repository", icon: <FolderKanban /> },
];

export function InstructorSidebar(
  props: Omit<React.ComponentProps<typeof AppSidebar>, "navItems">,
) {
  return (
    <AppSidebar
      navItems={navItems}
      brand={{ type: "image", src: "/img/logo.png", alt: "logo" }}
      brandName={<SidebarWelcome />}
      subtitle={ROLE_LABELS.INSTRUCTOR}
      {...props}
    />
  );
}
