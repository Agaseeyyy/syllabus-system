"use client";

import { Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { FormSubmitButton } from "@/shared/components/forms/form-submit-button";
import { Button } from "../ui/button";
import { cn } from "@/shared/utils/utils";

type ConfirmDeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description: React.ReactNode;
  confirmText?: string;
  pendingText?: string;
  formAction: (formData: FormData) => void;
  children?: React.ReactNode;
  icon?: React.ReactNode;
} & Omit<React.ComponentProps<typeof AlertDialogAction>, "asChild" | "onClick">;

export function ConfirmDeleteDialog({
  open,
  onOpenChange,
  title = "Delete Item?",
  description,
  confirmText = "Delete",
  pendingText = "Deleting...",
  formAction,
  children,
  icon,
  ...props
}: ConfirmDeleteDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia
            className={cn(
              "bg-destructive/10 text-destructive",
              props.className,
            )}
          >
            {icon ? icon : <Trash2 className="size-5" />}
          </AlertDialogMedia>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <form action={formAction}>
            {children}
            <AlertDialogAction
              variant={props.variant ?? "destructive"}
              asChild
              onClick={(e) => {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }}
            >
              <FormSubmitButton
                variant={props.variant ?? "ghost"}
                idleText={confirmText}
                pendingText={pendingText}
              />
            </AlertDialogAction>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
