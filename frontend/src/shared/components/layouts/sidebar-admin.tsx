"use client";

import { IconDashboard, IconUsers } from "@tabler/icons-react";
import { Settings, ScrollText, DatabaseZap, KeyRound } from "lucide-react";
import { AppSidebar } from "@/shared/components/layouts/app-sidebar";
import type { NavItem } from "@/shared/components/layouts/app-sidebar";

const navItems: NavItem[] = [
  { title: "Dashboard", url: "/admin/dashboard", icon: IconDashboard },
  { title: "Audit Logs", url: "/admin/audit-logs", icon: ScrollText },
  { title: "Book Sync", url: "/admin/book-sync", icon: DatabaseZap },
  { title: "AI & API Keys", url: "/admin/api-keys", icon: KeyRound },
  { title: "Users", url: "/admin/users", icon: IconUsers },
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
