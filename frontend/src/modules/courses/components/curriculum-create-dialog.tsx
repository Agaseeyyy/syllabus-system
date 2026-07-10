"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { createCurriculumAction } from "@/modules/courses/actions/curriculum-actions";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/components/ui/form";

const schema = z.object({
  name: z.string().min(1, "Name is required"),
});
type Values = z.infer<typeof schema>;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CurriculumCreateDialog({ open, onOpenChange }: Props) {
  const form = useForm<Values>({
    resolver: zodResolver(schema as any) as any,
    defaultValues: { name: "" },
  });
  const [error, setError] = useState<string | null>(null);

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const result = await createCurriculumAction(values);
    if (result.ok) {
      form.reset();
      onOpenChange(false);
    } else {
      setError(result.error);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Curriculum</DialogTitle>
          <DialogDescription>
            Create a curriculum to group related courses.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Curriculum name</FormLabel>
                  <FormControl>
                    <Input placeholder="BSCS 2024 Curriculum" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {error ? (
              <p className="text-destructive text-sm">{error}</p>
            ) : null}
            <DialogFooter>
              <Button type="submit">Create curriculum</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
