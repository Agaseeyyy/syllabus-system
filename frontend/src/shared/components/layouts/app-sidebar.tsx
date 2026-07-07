"use client";
import {
  IconBook,
  IconCamera,
  IconChartBar,
  IconDashboard,
  IconDatabase,
  IconFileAi,
  IconFileDescription,
  IconFileWord,
  IconHelp,
  IconReport,
  IconSearch,
  IconSettings,
} from "@tabler/icons-react";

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
import { LayoutTemplateIcon, PencilLineIcon, FolderKanban } from "lucide-react";
import Link from "next/link";
import { authClient } from "@/modules/auth/lib/auth-client";
import { useRouter } from "next/navigation";
import { useTopLoader } from "nextjs-toploader";
import Image from "next/image";

const data = {
  navMain: [
    {
      title: "Dashboard",
      url: "/instructors/dashboard",
      icon: IconDashboard,
    },
    {
      title: "My Syllabi",
      url: "/instructors/syllabi",
      icon: IconChartBar,
      subItems: [
        {
          title: "Syllabi List",
          url: "/instructors/syllabi-list",
        },
        {
          title: "Create Syllabus",
          url: "/instructors/syllabi-list/create-syllabus",
        },
      ],
    },
    {
      title: "Templates",
      url: "/instructors/template-library",
      icon: LayoutTemplateIcon,
    },
    {
      title: "Courses",
      url: "/instructors/courses",
      icon: IconBook,
    },
    {
      title: "Repository",
      url: "/instructors/repository",
      icon: FolderKanban,
    },
  ],
  navClouds: [
    {
      title: "Capture",
      icon: IconCamera,
      isActive: true,
      url: "#",
      items: [
        {
          title: "Active Proposals",
          url: "#",
        },
        {
          title: "Archived",
          url: "#",
        },
      ],
    },
    {
      title: "Proposal",
      icon: IconFileDescription,
      url: "#",
      items: [
        {
          title: "Active Proposals",
          url: "#",
        },
        {
          title: "Archived",
          url: "#",
        },
      ],
    },
    {
      title: "Prompts",
      icon: IconFileAi,
      url: "#",
      items: [
        {
          title: "Active Proposals",
          url: "#",
        },
        {
          title: "Archived",
          url: "#",
        },
      ],
    },
  ],
  navSecondary: [
    {
      title: "Settings",
      url: "#",
      icon: IconSettings,
    },
    {
      title: "Get Help",
      url: "#",
      icon: IconHelp,
    },
    {
      title: "Search",
      url: "#",
      icon: IconSearch,
    },
  ],
  documents: [
    {
      name: "Data Library",
      url: "#",
      icon: IconDatabase,
    },
    {
      name: "Reports",
      url: "#",
      icon: IconReport,
    },
    {
      name: "Word Assistant",
      url: "#",
      icon: IconFileWord,
    },
  ],
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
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
                <div className="flex aspect-square w-auto items-center justify-center rounded-lg">
                  <Image
                    src={"/img/logo.png"}
                    alt="logo"
                    width={32}
                    height={32}
                    loading="lazy"
                    style={{ width: "auto" }}
                  />
                </div>

                <div className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-semibold text-foreground">
                    CSPC<span className="text-primary">SAM</span>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    SYLLABUS ASSISTANT MANAGER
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
