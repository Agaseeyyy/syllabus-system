"use client";

import type { CSSProperties, ReactNode } from "react";

interface PhantomSkeletonProps {
  children: ReactNode;
  style?: CSSProperties;
}

export function PhantomSkeleton({ children, style }: PhantomSkeletonProps) {
  return (
    <phantom-ui
      loading
      animation="shimmer"
      reveal={0}
      suppressHydrationWarning
      style={{ display: "block", ...style } as Record<string, string>}
    >
      {children}
    </phantom-ui>
  );
}
