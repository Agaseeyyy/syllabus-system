import { IconBook, IconChartBar, IconDashboard } from "@tabler/icons-react";
import { LayoutTemplateIcon, FolderKanban } from "lucide-react";
import { AppSidebar } from "@/shared/components/layouts/app-sidebar";
import type { NavItem } from "@/shared/components/layouts/app-sidebar";

const navItems: NavItem[] = [
  { title: "Dashboard", url: "/instructors/dashboard", icon: <IconDashboard /> },
  {
    title: "My Syllabi",
    url: "/instructors/syllabi",
    icon: <IconChartBar />,
    subItems: [
      { title: "Syllabi List", url: "/instructors/syllabi-list" },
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
      { title: "Curricula", url: "/instructors/curricula" },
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
      brandName={
        <>
          Welcome to <span className="text-primary">SAM</span>
        </>
      }
      subtitle="SYLLABUS ASSISTANT MANAGER"
      {...props}
    />
  );
}
