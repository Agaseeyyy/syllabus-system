"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Button } from "@/shared/components/ui/button";
import { MoreVertical } from "lucide-react";
import { cn } from "@/shared/utils/utils";
import type { LucideIcon } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ActionMenuItem =
  | {
      type: "item";
      label: string;
      icon?: LucideIcon;
      variant?: "default" | "destructive";
      onClick?: () => void;
      title?: string;
      disabled?: boolean;
    }
  | { type: "separator" };

export interface ActionMenuProps {
  items: ActionMenuItem[];
  /** Extra className on the trigger button. */
  triggerClassName?: string;
  /** Dropdown alignment. Defaults to "end". */
  align?: "start" | "center" | "end";
  /** Width of the dropdown panel. Defaults to "w-44". */
  contentClassName?: string;
  disabled?: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ActionMenu({
  items,
  triggerClassName,
  align = "end",
  contentClassName = "w-44",
}: ActionMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        asChild
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <Button
          variant="ghost"
          size="touch"
          data-prevent-row-click
          className={cn(
            "text-muted-foreground hover:text-foreground data-[state=open]:bg-accent",
            triggerClassName,
          )}
        >
          <MoreVertical className="size-4" />
          <span className="sr-only">Open menu</span>
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align={align} className={contentClassName}>
        {items.map((item, index) => {
          if (item.type === "separator") {
            return <DropdownMenuSeparator key={`sep-${index}`} />;
          }

          const Icon = item.icon;
          const isDestructive = item.variant === "destructive";

          return (
            <DropdownMenuItem
              key={`${item.label}-${index}`}
              onSelect={() => {
                if (!item.disabled) {
                  item.onClick?.();
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
              }}
              title={item.title ? item.title : undefined}
              className={cn(
                "gap-2 cursor-pointer",
                isDestructive &&
                  "text-destructive focus:text-destructive focus:bg-destructive/10",
                item.disabled === true &&
                  "opacity-50 cursor-not-allowed pointer-events-auto!",
              )}
              disabled={item.disabled}
            >
              {Icon && (
                <Icon
                  className={cn(
                    "size-3.5 shrink-0",
                    isDestructive && "text-destructive",
                  )}
                />
              )}
              {item.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
