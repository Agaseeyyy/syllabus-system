"use client";

import {
  BookOpen,
  ClipboardCheck,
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
  { title: "Finalization Queue", url: "/dean-staff/finalization-queue", icon: ClipboardCheck },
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

export function DeanStaffSidebar({
  finalizationCount = 0,
  ...props
}: Omit<React.ComponentProps<typeof AppSidebar>, "navItems"> & {
  finalizationCount?: number;
}) {
  const items = navItems.map((item) =>
    item.title === "Finalization Queue" && finalizationCount > 0
      ? { ...item, badge: finalizationCount }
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
