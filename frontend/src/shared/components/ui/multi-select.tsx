"use client";

import * as React from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { cn } from "@/shared/utils/utils";
import { Badge } from "@/shared/components/ui/badge";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";

export type MultiSelectOption = {
  id?: string;
  label: string;
  value: string;
  disabled?: boolean;
  disabledReason?: string;
};

interface MultiSelectProps {
  options?: MultiSelectOption[];
  value: string[];
  onChange: (selected: string[]) => void;
  placeholder?: string;
  className?: string;
  isLoading?: boolean;
  disabled?: boolean;
  "aria-invalid"?: boolean;
}

export default function MultiSelect({
  options,
  value,
  onChange,
  placeholder = "Select items...",
  className,
  isLoading = false,
  disabled = false,
  "aria-invalid": ariaInvalid,
}: MultiSelectProps) {
  const [open, setOpen] = React.useState(false);

  const handleUnselect = (item: string) => {
    onChange(value.filter((i) => i !== item));
  };

  const handleSelect = (item: string) => {
    if (value.includes(item)) {
      handleUnselect(item);
    } else {
      onChange([...value, item]);
    }
  };

  return (
    <div className={cn("w-full", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          type="button"
          data-slot="multi-select-trigger"
          disabled={disabled}
          aria-expanded={open}
          aria-invalid={ariaInvalid}
          className={cn(
            "flex min-h-8 w-full items-start gap-2 rounded-lg border border-input bg-transparent py-1.5 pr-2 pl-2.5 text-left text-sm transition-colors outline-none select-none",
            "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
            "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
            "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
            "dark:bg-input/30 dark:hover:bg-input/50",
            "dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
            "data-[state=open]:border-ring",
          )}
        >
          <div
            className={cn(
              "flex min-h-6 min-w-0 flex-1 flex-wrap items-center gap-1",
              "[scrollbar-width:thin] [scrollbar-color:hsl(var(--border))_transparent]",
            )}
          >
            {value.length === 0 ? (
              <span className="text-muted-foreground line-clamp-2 py-0.5">
                {placeholder}
              </span>
            ) : (
              value.map((item) => {
                const option = options?.find((opt) => opt.value === item);
                return (
                  <Badge
                    key={item}
                    variant="secondary"
                    className="rounded-md px-1.5 py-0 font-normal"
                  >
                    <span className="max-w-[200px] truncate">
                      {option?.label ?? item}
                    </span>
                    <span
                      role="button"
                      tabIndex={0}
                      className={cn(
                        "hover:bg-destructive/15 hover:text-destructive -mr-0.5 rounded-sm p-0.5 transition-colors",
                        "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                      )}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onKeyDown={(e) =>
                        e.key === "Enter" && handleUnselect(item)
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUnselect(item);
                      }}
                    >
                      <X className="size-3 shrink-0" aria-hidden />
                      <span className="sr-only">Remove {item}</span>
                    </span>
                  </Badge>
                );
              })
            )}
          </div>
          <div className="pointer-events-none flex shrink-0 self-center border-l border-border py-0.5 pl-2">
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground opacity-60" />
          </div>
        </PopoverTrigger>
        <PopoverContent
          className={cn(
            "w-[var(--radix-popover-trigger-width)] min-w-[min(100vw-2rem,var(--radix-popover-trigger-width))] max-h-[var(--radix-popover-content-available-height)] gap-0 overflow-hidden p-0",
          )}
          align="start"
        >
          <Command className="flex h-full min-h-0 flex-col rounded-lg border-0 shadow-none">
            <CommandInput autoFocus={false} placeholder="Search items..." />
            <CommandList className="min-h-0 flex-1">
              <CommandEmpty className="p-0">
                {isLoading ? (
                  <div className="p-2">
                    {Array.from({ length: 6 }).map((_, index) => (
                      <Skeleton
                        key={index}
                        className="mb-1 h-4 w-full last:mb-0"
                      />
                    ))}
                  </div>
                ) : (
                  <div className="text-muted-foreground py-6 text-center text-sm">
                    No items found.
                  </div>
                )}
              </CommandEmpty>
              <CommandGroup className="p-1">
                {options?.map((option) => {
                  const item = (
                    <CommandItem
                      value={`${option.label} ${option.value}`}
                      disabled={option.disabled}
                      onSelect={() => {
                        if (!option.disabled) handleSelect(option.value);
                      }}
                    >
                      <Check
                        className={cn(
                          "size-4 shrink-0",
                          value.includes(option.value)
                            ? "opacity-100"
                            : "opacity-0",
                        )}
                      />
                      {option.label}
                    </CommandItem>
                  );

                  if (!option.disabled || !option.disabledReason) {
                    return <React.Fragment key={option.id ?? option.value}>{item}</React.Fragment>;
                  }

                  return (
                    <Tooltip key={option.id ?? option.value}>
                      <TooltipTrigger asChild>
                        <div className="w-full cursor-not-allowed">{item}</div>
                      </TooltipTrigger>
                      <TooltipContent side="right" sideOffset={8}>
                        {option.disabledReason}
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
