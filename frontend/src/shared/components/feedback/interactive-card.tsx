"use client";

import type { ComponentProps } from "react";
import { motion } from "motion/react";

import { cn } from "@/shared/utils/utils";

interface InteractiveCardProps extends Omit<ComponentProps<typeof motion.div>, "transition"> {
  hoverY?: number;
  hoverScale?: number;
  hoverBoxShadow?: string;
}

export function InteractiveCard({
  className,
  hoverY = -2,
  hoverScale = 1.01,
  hoverBoxShadow,
  children,
  ...props
}: InteractiveCardProps) {
  const hoverState: Record<string, number | string> = {
    y: hoverY,
    scale: hoverScale,
  };

  if (hoverBoxShadow) {
    hoverState.boxShadow = hoverBoxShadow;
  }

  return (
    <motion.div
      className={cn("h-full", className)}
      whileHover={hoverState}
      whileTap={{ scale: 0.98 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      {...props}
    >
      {children}
    </motion.div>
  );
}
