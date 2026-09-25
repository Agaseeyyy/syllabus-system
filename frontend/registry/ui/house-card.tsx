import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/utils/utils"

// House spacing scale exposed as a closed `gap` prop so call sites never
// pass raw gap-* classes (the no-restyle rule flags those).
const gap = {
  "0": "gap-0",
  "1": "gap-1",
  "1.5": "gap-1.5",
  "2": "gap-2",
  "3": "gap-3",
  "4": "gap-4",
  "5": "gap-5",
} as const

const cardVariants = cva(
  "group/card flex flex-col gap-4 overflow-hidden rounded-xl bg-card py-4 text-sm text-card-foreground has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 data-[size=sm]:gap-3 data-[size=sm]:py-3 data-[size=sm]:has-data-[slot=card-footer]:pb-0 *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl",
  {
    variants: {
      size: { default: "", sm: "" },
      edge: {
        ring: "ring-1 ring-foreground/10",
        border: "border border-border",
      },
      shadow: {
        xs: "shadow-xs",
        sm: "shadow-sm",
        none: "shadow-none",
      },
      // Surface overrides for cards that sit on other cards or panels.
      shade: {
        faint: "bg-card/40",
        solid: "bg-card/95",
        sidebar: "border-sidebar-border bg-sidebar/50",
      },
      // Tinted callout: tint supplies the border color, pair with edge="border".
      tint: {
        "chart-1": "border-chart-1/40 bg-chart-1/5",
        "chart-2": "border-chart-2/40 bg-chart-2/5",
        "chart-3": "border-chart-3/40 bg-chart-3/5",
        "chart-4": "border-chart-4/40 bg-chart-4/5",
        "chart-5": "border-chart-5/40 bg-chart-5/5",
        success: "border-success/40 bg-success/5",
        destructive: "border-destructive/40 bg-destructive/5",
      },
      // Accent stripe for stat/highlight cards.
      accent: {
        "chart-1": "border-t-4 border-t-chart-1",
        "chart-2": "border-t-4 border-t-chart-2",
        "chart-3": "border-t-4 border-t-chart-3",
        primary: "border-t-4 border-t-primary",
      },
      hoverable: {
        true: "cursor-pointer opacity-90 transition-all duration-300 hover:shadow-md hover:opacity-100",
      },
      gap,
    },
    defaultVariants: {
      size: "default",
      edge: "ring",
    },
  }
)

function Card({
  className,
  size = "default",
  edge,
  shadow,
  shade,
  tint,
  accent,
  hoverable,
  gap: gapValue,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cn(
        cardVariants({ size, edge, shadow, shade, tint, accent, hoverable, gap: gapValue }),
        className
      )}
      {...props}
    />
  )
}

const cardHeaderVariants = cva(
  "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-4 group-data-[size=sm]/card:px-3 has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-4 group-data-[size=sm]/card:[.border-b]:pb-3",
  {
    variants: {
      divider: { true: "border-b" },
      compact: { true: "pb-2" },
      gap,
    },
  }
)

function CardHeader({
  className,
  divider,
  compact,
  gap: gapValue,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardHeaderVariants>) {
  return (
    <div
      data-slot="card-header"
      className={cn(cardHeaderVariants({ divider, compact, gap: gapValue }), className)}
      {...props}
    />
  )
}

const cardTitleVariants = cva(
  "leading-snug font-medium group-data-[size=sm]/card:text-sm",
  {
    variants: {
      size: {
        xs: "text-xs",
        sm: "text-sm",
        base: "text-base",
        lg: "text-lg",
      },
      weight: {
        medium: "font-medium",
        semibold: "font-semibold",
        bold: "font-bold",
      },
      tone: {
        muted: "text-muted-foreground",
        destructive: "text-destructive",
      },
      truncate: { true: "truncate" },
      numbers: { true: "tabular-nums" },
    },
    defaultVariants: {
      size: "base",
      weight: "medium",
    },
  }
)

function CardTitle({
  className,
  size,
  weight,
  tone,
  truncate,
  numbers,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardTitleVariants>) {
  return (
    <div
      data-slot="card-title"
      className={cn(cardTitleVariants({ size, weight, tone, truncate, numbers }), className)}
      {...props}
    />
  )
}

const cardDescriptionVariants = cva("text-muted-foreground", {
  variants: {
    size: {
      xs: "text-xs",
      sm: "text-sm",
    },
    truncate: { true: "truncate" },
    relaxed: { true: "leading-relaxed" },
  },
  defaultVariants: {
    size: "sm",
  },
})

function CardDescription({
  className,
  size,
  truncate,
  relaxed,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardDescriptionVariants>) {
  return (
    <div
      data-slot="card-description"
      className={cn(cardDescriptionVariants({ size, truncate, relaxed }), className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className
      )}
      {...props}
    />
  )
}

const cardContentVariants = cva("px-4 group-data-[size=sm]/card:px-3", {
  variants: {
    size: {
      xs: "text-xs",
      sm: "text-sm",
    },
    tone: {
      muted: "text-muted-foreground",
    },
    // Visual sub-section inside a card (e.g. a details strip above the footer).
    sectioned: {
      true: "border-t border-border/40 bg-muted/5 py-3",
    },
    flush: {
      true: "px-0 group-data-[size=sm]/card:px-0",
    },
    gap,
  },
})

function CardContent({
  className,
  size,
  tone,
  sectioned,
  flush,
  gap: gapValue,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardContentVariants>) {
  return (
    <div
      data-slot="card-content"
      className={cn(
        cardContentVariants({ size, tone, sectioned, flush, gap: gapValue }),
        className
      )}
      {...props}
    />
  )
}

const cardFooterVariants = cva(
  "flex items-center rounded-b-xl p-4 group-data-[size=sm]/card:p-3",
  {
    variants: {
      divider: { true: "border-t", false: "border-t-0" },
      tone: {
        default: "bg-muted/50",
        plain: "bg-card",
        subtle: "bg-muted/15",
        sidebar: "bg-sidebar",
      },
      gap,
    },
    defaultVariants: {
      divider: true,
      tone: "default",
    },
  }
)

function CardFooter({
  className,
  divider,
  tone,
  gap: gapValue,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardFooterVariants>) {
  return (
    <div
      data-slot="card-footer"
      className={cn(cardFooterVariants({ divider, tone, gap: gapValue }), className)}
      {...props}
    />
  )
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}
