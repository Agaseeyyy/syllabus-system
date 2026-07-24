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
import { PencilLineIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTopLoader } from "nextjs-toploader";

import { NavMain } from "@/shared/components/navigation/nav-main";
import { NavUser } from "@/shared/components/navigation/nav-user";
import { authClient } from "@/modules/auth/lib/auth-client";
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

const data = {
  navMain: [
    {
      title: "Dashboard",
      url: "/dean-staff/dashboard",
      icon: LayoutDashboard,
    },
    {
      title: "Courses",
      url: "/dean-staff/courses",
      icon: BookOpen,
    },
    {
      title: "Curricula",
      url: "/dean-staff/curricula",
      icon: GraduationCap,
    },
    {
      title: "Finalization Queue",
      url: "/dean-staff/finalization-queue",
      icon: ClipboardCheck,
      badge: 12,
    },
    {
      title: "Repository",
      url: "#",
      icon: FolderKanban,
    },
    {
      title: "Templates",
      url: "/dean-staff/template-library",
      icon: LayoutTemplate,
    },
  ],
};

export function AppSidebarDeanStaff({
  ...props
}: React.ComponentProps<typeof Sidebar>) {
  const router = useRouter();
  const loader = useTopLoader();
  const { data: session } = authClient.useSession();
  const user = {
    name: session?.user.name ?? "Ms. J. Cruz",
    email: "Dean's Staff",
    avatar: session?.user.image ?? "",
  };

  async function handleLogout() {
    await authClient.signOut();
    loader.start();
    router.refresh();
    loader.done();
  }

  return (
    <Sidebar
      collapsible={props.collapsible || "icon"}
      {...props}
      className="bg-background group-data-[variant=sidebar]:p-0!"
      variant="sidebar"
    >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg">
              <Link href="/">
                <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <PencilLineIcon className="size-4" />
                </div>

                <div className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-semibold text-foreground">
                    Syllabus<span className="text-primary">Pilot</span>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    SYLLABUS SYSTEM
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <NavMain items={data.navMain} />
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip="Settings"
              className="py-5 my-0.5"
            >
              <Link href="/dean-staff/settings">
                <Settings />
                <span>Settings</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        <SidebarSeparator />
        <NavUser user={user} logout={handleLogout} />
      </SidebarFooter>
    </Sidebar>
  );
}
