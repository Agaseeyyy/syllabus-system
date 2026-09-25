import type { ReactNode } from "react";
import { PencilLineIcon } from "lucide-react";
import Link from "next/link";
import Image from "next/image";

import { NavMain, type NavItem, type NavGroup } from "@/shared/components/navigation/nav-main";
import { NavUserSession } from "@/shared/components/navigation/nav-user-session";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/shared/components/ui/sidebar";

export type { NavItem, NavGroup };

type Brand = { type: "image"; src: string; alt: string } | { type: "icon" };

type AppSidebarProps = React.ComponentProps<typeof Sidebar> & {
  navItems?: NavItem[];
  navGroups?: NavGroup[];
  brand?: Brand;
  brandName?: ReactNode;
  subtitle?: string;
  footer?: ReactNode;
};

const defaultBrand: Brand = { type: "icon" };

export function AppSidebar({
  navItems,
  navGroups,
  brand = defaultBrand,
  brandName = (
    <>
      Syllabus<span className="text-primary">Pilot</span>
    </>
  ),
  subtitle = "SYLLABUS SYSTEM",
  footer,
  ...props
}: AppSidebarProps) {
  return (
    <Sidebar
      collapsible={props.collapsible || "icon"}
      {...props}
      variant="sidebar"
    >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg">
              <Link href="/" aria-label="CSPC Syllabus System home">
                {brand.type === "image" ? (
                  <div className="flex size-8 items-center justify-center rounded-lg">
                    <Image
                      src={brand.src}
                      alt={brand.alt}
                      width={32}
                      height={32}
                      className="size-8"
                      loading="lazy"
                    />
                  </div>
                ) : (
                  <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <PencilLineIcon className="size-4" />
                  </div>
                )}

                <div className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-semibold text-foreground">{brandName}</span>
                  <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <NavMain items={navItems} groups={navGroups} />
      </SidebarContent>

      <SidebarFooter>
        {footer}
        <SidebarSeparator className={footer ? "" : "mb-10"} />
        <NavUserSession />
      </SidebarFooter>
    </Sidebar>
  );
}
