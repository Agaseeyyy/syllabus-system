"use client";

import type { Control } from "react-hook-form";

import type { CurriculumFormValues } from "@/modules/courses/lib/schemas";
import type { ProgramOption } from "@/modules/courses/types";
import { Input } from "@/shared/components/ui/input";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

type Props = {
  control: Control<CurriculumFormValues>;
  programs: ProgramOption[];
};

export function CurriculumConfigFields({ control, programs }: Props) {
  return (
    <div className="shrink-0 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 w-full min-w-0">
      <FormField
        control={control}
        name="name"
        render={({ field }) => (
          <FormItem className="min-w-0">
            <FormLabel>Curriculum Program Title</FormLabel>
            <FormControl>
              <Input placeholder="e.g. BSCS 2024 Curriculum" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="programId"
        render={({ field }) => (
          <FormItem className="min-w-0">
            <FormLabel>Program</FormLabel>
            <Select
              value={field.value}
              onValueChange={field.onChange}
            >
              <FormControl>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select program" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {programs.map((program) => (
                  <SelectItem key={program.id} value={program.id}>
                    {program.id} · {program.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}
