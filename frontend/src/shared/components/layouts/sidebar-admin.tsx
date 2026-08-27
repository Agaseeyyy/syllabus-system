"use client";

import { IconDashboard, IconUsers } from "@tabler/icons-react";
import {
  Settings,
  ScrollText,
  DatabaseZap,
  KeyRound,
  BookOpen,
  LayoutTemplate,
  FolderKanban,
  ClipboardCheck,
} from "lucide-react";
import { AppSidebar } from "@/shared/components/layouts/app-sidebar";
import type { NavItem } from "@/shared/components/layouts/app-sidebar";

const navItems: NavItem[] = [
  { title: "Dashboard", url: "/admin/dashboard", icon: IconDashboard },
  {
    title: "Academics",
    url: "/dean-staff/courses",
    icon: BookOpen,
    subItems: [
      { title: "Courses", url: "/dean-staff/courses" },
      { title: "Curricula", url: "/dean-staff/curricula" },
    ],
  },
  { title: "Templates", url: "/dean-staff/template-library", icon: LayoutTemplate },
  { title: "Repository", url: "/dean-staff/repository", icon: FolderKanban },
  { title: "Print Queue", url: "/dean-staff/print-queue", icon: ClipboardCheck },
  { title: "Users", url: "/admin/users", icon: IconUsers },
  { title: "AI & API Keys", url: "/admin/api-keys", icon: KeyRound },
  { title: "Book Sync", url: "/admin/book-sync", icon: DatabaseZap },
  { title: "Audit Logs", url: "/admin/audit-logs", icon: ScrollText },
  { title: "Settings", url: "/admin/settings", icon: Settings },
];

export function AdminSidebar({
  ...props
}: Omit<React.ComponentProps<typeof AppSidebar>, "navItems" | "brandName">) {
  return (
    <AppSidebar
      {...props}
      navItems={navItems}
      brand={{ type: "image", src: "/img/logo.png", alt: "logo" }}
      brandName={<>CSPC<span className="text-primary">SAM</span></>}
      subtitle="ADMIN CONSOLE"
    />
  );
}
