"use client";

import { Check, PlusIcon } from "lucide-react";

import type { CurriculumOption } from "@/modules/courses/types/curriculum";
import { Button } from "@/shared/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/components/ui/command";
import { cn } from "@/shared/utils/utils";

type Props = {
  curricula: CurriculumOption[];
  selectedIds: string[];
  onToggle: (curriculumId: string) => void;
};

// Searchable curriculum multi-select popover. Purely presentational: it reports
// the toggled id and lets the caller own the field-array mutation.
export function CurriculumPlacementPicker({ curricula, selectedIds, onToggle }: Props) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
        >
          <PlusIcon className="size-4" />
          Add Placements
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--width-picker)" align="end">
        <Command>
          <CommandInput placeholder="Search curriculum..." className="h-8" />
          <CommandList className="max-h-62.5 overflow-y-auto">
            <CommandEmpty>
              No curricula found
            </CommandEmpty>
            <CommandGroup>
              {curricula.map((c) => {
                const isSelected = selectedIds.includes(c.id);

                return (
                  <CommandItem
                    key={c.id}
                    value={c.name}
                    onSelect={() => onToggle(c.id)}
                    className="flex items-center cursor-pointer"
                  >
                    <Check
                      className={cn(
                        "mr-2 size-3.5 shrink-0",
                        isSelected ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <span className="truncate">{c.name}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
