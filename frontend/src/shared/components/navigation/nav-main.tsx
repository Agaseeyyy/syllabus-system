"use client";
import { useMemo, type ReactNode } from "react";

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/shared/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../ui/collapsible";
import { ChevronRight } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";

export type NavItem = {
  title: string;
  url: string;
  icon?: ReactNode;
  /** Optional count badge displayed on the right of the label. Hidden in icon-collapsed mode. */
  badge?: number;
  subItems?: { title: string; url: string; default?: boolean }[];
};

export type NavGroup = {
  label?: string;
  items: NavItem[];
};

type Props = {
  items?: NavItem[];
  groups?: NavGroup[];
};

export function NavMain({ items, groups }: Props) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { state, isMobile } = useSidebar();
  // Icon mode cannot show the submenu. The parent navigates to its first child.
  const iconMode = state === "collapsed" && !isMobile;

  const normalizedGroups: NavGroup[] = useMemo(() => {
    if (groups && groups.length > 0) return groups;
    if (items && items.length > 0) return [{ label: "General", items }];
    return [];
  }, [groups, items]);

  // Sub-items can target a specific view of the same route with a query param
  // (e.g. the My/All syllabus tabs). Compare the full target, not just the path.
  function isSubItemActive(url: string) {
    if (url === "#") return false;
    const [path, query = ""] = url.split("?");
    if (path !== pathname) return false;
    for (const [key, value] of new URLSearchParams(query)) {
      if (searchParams.get(key) !== value) return false;
    }
    return true;
  }

  return (
    <>
      {normalizedGroups.map((group, groupIdx) => (
        <SidebarGroup key={group.label ?? groupIdx}>
          {group.label ? (
            <SidebarGroupLabel>
              {group.label}
            </SidebarGroupLabel>
          ) : null}
          <SidebarGroupContent>
            <SidebarMenu>
              {group.items.map((item) => {
                const isActive = item.url !== "#" && item.url === pathname;
                const activeSubItem =
                  item.subItems?.find((sub) => isSubItemActive(sub.url)) ??
                  item.subItems?.find(
                    (sub) => sub.default && sub.url.split("?")[0] === pathname,
                  );
                const hasActiveSubItem = Boolean(activeSubItem);

                if (item.subItems && item.subItems.length > 0) {
                  if (iconMode) {
                    return (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                          asChild
                          size="lg"
                          tooltip={item.title}
                          className="my-0.5 group-data-[collapsible=icon]:justify-center"
                          isActive={isActive || !!hasActiveSubItem}
                        >
                          <Link href={item.subItems[0].url}>
                            {item.icon}
                            <span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  }
                  return (
                    <Collapsible
                      key={item.title}
                      asChild
                      defaultOpen={!!hasActiveSubItem}
                      className="group/collapsible"
                    >
                      <SidebarMenuItem>
                        <CollapsibleTrigger asChild>
                          <SidebarMenuButton
                            size="lg"
                            tooltip={item.title}
                            className="my-0.5 group-data-[collapsible=icon]:justify-center"
                            isActive={isActive || !!hasActiveSubItem}
                          >
                            {item.icon}
                            <span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
                            <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                          </SidebarMenuButton>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <SidebarMenuSub>
                            {item.subItems.map((subItem) => (
                              <SidebarMenuSubItem key={subItem.title}>
                                <SidebarMenuSubButton
                                  asChild
                                  isActive={subItem.url === activeSubItem?.url}
                                >
                                  <Link href={subItem.url}>{subItem.title}</Link>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            ))}
                          </SidebarMenuSub>
                        </CollapsibleContent>
                      </SidebarMenuItem>
                    </Collapsible>
                  );
                }

            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  asChild
                  size="lg"
                  tooltip={item.title}
                  className="my-0.5 group-data-[collapsible=icon]:justify-center"
                  isActive={isActive}
                >
                  <Link href={item.url}>
                    {item.icon}
                    <span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
                    {item.badge != null && item.badge > 0 && (
                      <span className="ml-auto flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground group-data-[collapsible=icon]:hidden">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    )}
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ))}
</>
  );
}
