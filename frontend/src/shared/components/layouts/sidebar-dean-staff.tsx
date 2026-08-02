"use client";

import {
  BookOpen,
  ClipboardCheck,
  FolderKanban,
  GraduationCap,
  LayoutDashboard,
  LayoutTemplate,
  Settings,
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
  { title: "Courses", url: "/dean-staff/courses", icon: BookOpen },
  { title: "Curricula", url: "/dean-staff/curricula", icon: GraduationCap },
  { title: "Finalization Queue", url: "/dean-staff/finalization-queue", icon: ClipboardCheck, badge: 12 },
  { title: "Repository", url: "#", icon: FolderKanban },
  { title: "Templates", url: "/dean-staff/template-library", icon: LayoutTemplate },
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

export function DeanStaffSidebar(
  props: Omit<React.ComponentProps<typeof AppSidebar>, "navItems">,
) {
  return <AppSidebar navItems={navItems} footer={footer} {...props} />;
}
