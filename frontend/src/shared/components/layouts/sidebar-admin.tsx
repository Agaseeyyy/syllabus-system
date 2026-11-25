import { IconDashboard, IconUsers } from "@tabler/icons-react";
import {
  Settings,
  ScrollText,
  DatabaseZap,
  BookOpen,
  FileText,
  Library,
  LayoutTemplate,
  FolderKanban,
  RefreshCw,
} from "lucide-react";
import { AppSidebar } from "@/shared/components/layouts/app-sidebar";
import { SidebarWelcome } from "@/shared/components/navigation/sidebar-welcome";
import { ROLE_LABELS } from "@/shared/constants/roles";
import type { NavGroup } from "@/shared/components/layouts/app-sidebar";

const navGroups: NavGroup[] = [
  {
    label: "Overview",
    items: [{ title: "Dashboard", url: "/admin/dashboard", icon: <IconDashboard /> }],
  },
  {
    label: "Academic Management",
    items: [
      {
        title: "Academics",
        url: "/admin/courses",
        icon: <BookOpen />,
        subItems: [
          { title: "Courses", url: "/admin/courses" },
          { title: "Curricula", url: "/admin/curricula" },
        ],
      },
      { title: "Templates", url: "/admin/template-library", icon: <LayoutTemplate /> },
      {
        title: "Syllabus",
        url: "/admin/syllabi-list",
        icon: <FileText />,
        subItems: [
          { title: "My syllabi", url: "/admin/syllabi-list?scope=mine", default: true },
          { title: "All syllabi", url: "/admin/syllabi-list?scope=all" },
          {
            title: "Create Syllabus",
            url: "/admin/syllabi-list/create-syllabus",
          },
        ],
      },
      { title: "Repository", url: "/admin/repository", icon: <FolderKanban /> },
    ],
  },
  {
    label: "System & Services",
    items: [
      { title: "Users", url: "/admin/users", icon: <IconUsers /> },
      { title: "SIAS Sync", url: "/admin/sias-sync", icon: <RefreshCw /> },
      { title: "Books", url: "/admin/books", icon: <Library /> },
      { title: "Book Sync", url: "/admin/book-sync", icon: <DatabaseZap /> },
    ],
  },
  {
    label: "Governance",
    items: [
      { title: "Audit Logs", url: "/admin/audit-logs", icon: <ScrollText /> },
      { title: "Settings", url: "/admin/settings", icon: <Settings /> },
    ],
  },
];

export function AdminSidebar({
  ...props
}: Omit<React.ComponentProps<typeof AppSidebar>, "navItems" | "navGroups" | "brandName">) {
  return (
    <AppSidebar
      {...props}
      navGroups={navGroups}
      brand={{ type: "image", src: "/img/logo.png", alt: "logo" }}
      brandName={<SidebarWelcome />}
      subtitle={ROLE_LABELS.ADMIN}
    />
  );
}
