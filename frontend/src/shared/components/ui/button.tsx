import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/shared/utils/utils";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        success:
          "bg-success text-success-foreground hover:bg-success/85 focus-visible:border-success/50 focus-visible:ring-success/30",
        link: "text-primary underline-offset-4 hover:underline",
        "link-on-dark": "text-xs font-normal text-white/40 underline underline-offset-2 hover:text-white/60 focus-visible:ring-white/40",
        quiet:
          "text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        "quiet-destructive":
          "text-muted-foreground hover:bg-destructive/10 hover:text-destructive aria-expanded:bg-destructive/10 aria-expanded:text-destructive dark:hover:bg-destructive/20",
        toggle:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50 data-[state=on]:bg-primary/15 data-[state=on]:text-primary",
        "soft-success":
          "border-success/30 bg-success/10 text-success hover:bg-success/20",
        "soft-destructive":
          "border-destructive/30 bg-transparent text-destructive hover:bg-destructive/10 hover:text-destructive",
        muted:
          "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
        "accent-ghost": "text-primary hover:bg-primary/10 hover:text-primary",
        surface: "border-border bg-card text-foreground hover:bg-accent",
        tab:
          "border-transparent text-xs md:text-sm whitespace-nowrap shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground aria-[selected=true]:border-border aria-[selected=true]:bg-background aria-[selected=true]:text-foreground aria-[selected=true]:font-semibold aria-[selected=true]:shadow-xs",
        "outline-toggle":
          "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground data-[state=on]:border-primary/30 data-[state=on]:bg-primary/10 data-[state=on]:text-primary",
        "on-dark":
          "border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white",
        "brand-white": "bg-white text-gray-900 shadow-lg hover:bg-white/90",
      },
      dashed: { true: "border-dashed" },
      reveal: {
        true: "opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100",
      },
      pill: { true: "rounded-full" },
      size: {
        default:
          "h-8 text-xs gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
        bare: "size-auto p-0",
        touch:
          "min-h-11 min-w-11 gap-1.5 px-3 text-sm has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        chip: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  dashed,
  reveal,
  pill,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(
        buttonVariants({ variant, size, dashed, reveal, pill, className }),
      )}
      {...props}
    />
  );
}

export { Button, buttonVariants };
