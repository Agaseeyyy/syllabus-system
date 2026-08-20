"use client";

import {
  IconDashboard,
  IconClipboardList,
  IconUsers,
} from "@tabler/icons-react";
import { BookOpen, GraduationCap, FolderKanban, LayoutTemplate, FileText } from "lucide-react";
import { AppSidebar } from "@/shared/components/layouts/app-sidebar";
import type { NavItem } from "@/shared/components/layouts/app-sidebar";

const navItems: NavItem[] = [
  { title: "Dashboard", url: "/program-chair/dashboard", icon: IconDashboard },
  {
    title: "Courses",
    url: "/program-chair/courses",
    icon: BookOpen,
    subItems: [{ title: "Courses List", url: "/program-chair/courses" }],
  },
  {
    title: "Curricula",
    url: "/program-chair/curricula",
    icon: GraduationCap,
    subItems: [{ title: "Curricula List", url: "/program-chair/curricula" }],
  },
  { title: "Review Queue", url: "/program-chair/review-queue", icon: IconClipboardList },
  { title: "Repository", url: "/program-chair/repository", icon: FolderKanban },
  { title: "Faculty", url: "/program-chair/faculty", icon: IconUsers },
  { title: "Templates", url: "/program-chair/template-library", icon: LayoutTemplate },
  {
    title: "Syllabi",
    url: "/program-chair/syllabi-list",
    icon: FileText,
    subItems: [{ title: "Syllabi List", url: "/program-chair/syllabi-list" }],
  },
];

export function ProgramChairSidebar({
  pendingCount = 0,
  ...props
}: Omit<React.ComponentProps<typeof AppSidebar>, "navItems"> & { pendingCount?: number }) {
  const items = navItems.map((item) =>
    item.title === "Review Queue" ? { ...item, badge: pendingCount } : item,
  );

  return (
    <AppSidebar
      navItems={items}
      brand={{ type: "image", src: "/img/logo.png", alt: "logo" }}
      brandName={<>CSPC<span className="text-primary">SAM</span></>}
      subtitle="SYLLABUS ASSISTANT MANAGER"
      {...props}
    />
  );
}
