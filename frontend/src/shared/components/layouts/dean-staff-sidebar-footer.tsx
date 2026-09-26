"use client";

import { Settings } from "lucide-react";
import Link from "next/link";
import {
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
} from "@/shared/components/ui/sidebar";

export function DeanStaffSidebarFooter() {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton asChild size="lg" tooltip="Settings" className="my-0.5 group-data-[collapsible=icon]:justify-center">
          <Link href="/dean-staff/settings">
            <Settings />
            <span className="group-data-[collapsible=icon]:hidden">Settings</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
