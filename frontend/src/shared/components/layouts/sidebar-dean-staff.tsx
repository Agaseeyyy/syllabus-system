"use client";

import {
  BookOpen,
  ClipboardCheck,
  FolderKanban,
  GraduationCap,
  LayoutDashboard,
  LayoutTemplate,
  Settings,
  Users,
} from "lucide-react";
import Link from "next/link";
import { AppSidebar } from "@/shared/components/layouts/app-sidebar";
import type { NavItem } from "@/shared/components/layouts/app-sidebar";
import {
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
} from "@/shared/components/ui/sidebar";

const navItems: NavItem[] = [
  { title: "Dashboard", url: "/dean-staff/dashboard", icon: LayoutDashboard },
  {
    title: "Courses",
    url: "/dean-staff/courses",
    icon: BookOpen,
    subItems: [{ title: "Courses List", url: "/dean-staff/courses" }],
  },
  {
    title: "Curricula",
    url: "/dean-staff/curricula",
    icon: GraduationCap,
    subItems: [{ title: "Curricula List", url: "/dean-staff/curricula" }],
  },
  { title: "Print Queue", url: "/dean-staff/print-queue", icon: ClipboardCheck },
  { title: "Templates", url: "/dean-staff/template-library", icon: LayoutTemplate },
  { title: "Faculty", url: "/dean-staff/faculty", icon: Users },
  { title: "Repository", url: "/dean-staff/repository", icon: FolderKanban },
];

const footer = (
  <SidebarMenu>
    <SidebarMenuItem>
      <SidebarMenuButton asChild tooltip="Settings" className="py-5 my-0.5">
        <Link href="/dean-staff/settings">
          <Settings />
          <span>Settings</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  </SidebarMenu>
);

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
      brandName={<>CSPC<span className="text-primary">SAM</span></>}
      subtitle="SYLLABUS ASSISTANT MANAGER"
      footer={footer}
      {...props}
    />
  );
}
