import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/shared/utils/utils"

const badgeVariants = cva(
  "group/badge inline-flex w-fit shrink-0 items-center justify-center overflow-hidden rounded-full border border-transparent font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        destructive:
          "bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline",
        muted: "border-border/70 bg-muted/60 text-muted-foreground",
        soft: "border-border bg-muted/40",
        warning: "border-chart-3/30 bg-chart-3/10 text-chart-3",
        success: "border-chart-2/30 bg-chart-2/10 text-chart-2",
      },
      // Tints follow the house bg/border/text pattern of one color token.
      tint: {
        primary: "border-primary/30 bg-primary/10 text-primary",
        "chart-1": "border-chart-1/30 bg-chart-1/10 text-chart-1",
        "chart-2": "border-chart-2/30 bg-chart-2/10 text-chart-2",
        "chart-3": "border-chart-3/30 bg-chart-3/10 text-chart-3",
        "chart-4": "border-chart-4/30 bg-chart-4/10 text-chart-4",
        "chart-5": "border-chart-5/30 bg-chart-5/10 text-chart-5",
        success: "border-success/30 bg-success/10 text-success",
        destructive: "border-destructive/30 bg-destructive/10 text-destructive",
      },
      size: {
        xs: "h-4 gap-0.5 px-1 text-[10px]",
        sm: "h-5 gap-1.5 px-1.5 text-xs",
        default: "h-5 gap-1.5 px-2 text-xs",
        pill: "h-5 gap-1.5 px-3 text-xs",
      },
      mono: { true: "font-mono" },
      semibold: { true: "font-semibold" },
      bold: { true: "font-bold" },
      normal: { true: "font-normal" },
      dashed: { true: "border-dashed" },
      capitalize: { true: "capitalize" },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  tint,
  size = "default",
  mono,
  semibold,
  bold,
  normal,
  dashed,
  capitalize,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant, tint, size, mono, semibold, bold, normal, dashed, capitalize }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
