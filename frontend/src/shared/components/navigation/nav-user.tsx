"use client";
import { IconDotsVertical, IconLogout, IconUserCircle } from "@tabler/icons-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/shared/components/ui/sidebar";
import { getInstructorInitials } from "@/shared/utils/utils";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

export function NavUser({
  user,
  logout,
  onProfile,
}: {
  user: {
    name: string;
    email: string;
    avatar: string;
  };
  logout: () => void;
  onProfile?: () => void;
}) {
  const { isMobile } = useSidebar();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <PhantomSkeleton loading={!user.name}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton size="lg">
                <Avatar>
                  <AvatarImage src={user.avatar} alt={user.name} />
                  <AvatarFallback>
                    {getInstructorInitials(user.name || "Jane Doe")}
                  </AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-medium">
                    {user.email || "jane@cspc.edu.ph"}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {user.name || "Jane Doe"}
                  </span>
                </div>
                <IconDotsVertical className="ml-auto size-4 group-data-[collapsible=icon]:hidden" />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
              side={isMobile ? "bottom" : "right"}
              align="end"
              sideOffset={4}
            >
              <DropdownMenuLabel>
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                  <Avatar className="size-8">
                    <AvatarImage
                      src={user.avatar}
                      alt={user.name}
                      loading="lazy"
                    />
                    <AvatarFallback>
                      {getInstructorInitials(user.name || "Jane Doe")}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">
                      {user.name || "Jane Doe"}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {user.email || "jane@cspc.edu.ph"}
                    </span>
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {onProfile ? (
                <>
                  <DropdownMenuItem onSelect={onProfile}>
                    <IconUserCircle />
                    Profile
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuItem onClick={logout} variant="destructive">
                <IconLogout />
                Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </PhantomSkeleton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
