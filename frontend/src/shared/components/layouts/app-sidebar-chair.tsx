"use client";

import {
  IconDashboard,
  IconClipboardList,
  IconUsers,
} from "@tabler/icons-react";
import { BookOpen, GraduationCap } from "lucide-react";

import { NavMain } from "@/shared/components/navigation/nav-main";
import { NavUser } from "@/shared/components/navigation/nav-user";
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
import { FolderKanban, PencilLineIcon } from "lucide-react";
import Link from "next/link";
import { authClient } from "@/modules/auth/lib/auth-client";
import { useRouter } from "next/navigation";
import { useTopLoader } from "nextjs-toploader";

const data = {
  navMain: [
    {
      title: "Dashboard",
      url: "/program-chair/dashboard",
      icon: IconDashboard,
    },
    {
      title: "Courses",
      url: "/program-chair/courses",
      icon: BookOpen,
    },
    {
      title: "Curricula",
      url: "/program-chair/curricula",
      icon: GraduationCap,
    },
    {
      title: "Review Queue",
      url: "/program-chair/review-queue",
      icon: IconClipboardList,
      badge: 12,
    },
    {
      title: "Repository",
      url: "/program-chair/repository",
      icon: FolderKanban,
    },
    {
      title: "Faculty",
      url: "/program-chair/faculty",
      icon: IconUsers,
    },
  ],
};

export function AppSidebarChair({
  ...props
}: React.ComponentProps<typeof Sidebar>) {
  const router = useRouter();
  const loader = useTopLoader();
  const { data: session } = authClient.useSession();
  const user = {
    name: session?.user.name ?? "",
    email: session?.user.email ?? "",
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
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shrink-0">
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
        <SidebarSeparator className="mb-10" />
        <NavUser user={user} logout={handleLogout} />
      </SidebarFooter>
    </Sidebar>
  );
}
