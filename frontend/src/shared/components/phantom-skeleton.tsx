"use client";

import { createElement } from "react";
import type { CSSProperties, ReactNode } from "react";

interface PhantomSkeletonProps {
  children: ReactNode;
  style?: CSSProperties;
}

// The phantom-ui custom element mutates its own attributes on upgrade
// (shimmer-direction, aria-busy), so SSR HTML never matches client HTML and
// React logs a hydration mismatch without suppressHydrationWarning. Its
// generated JSX attribute types do not include that React-only prop, so the
// element is created via createElement to pass it through.
export function PhantomSkeleton({ children, style }: PhantomSkeletonProps) {
  return createElement(
    "phantom-ui",
    {
      loading: true,
      animation: "shimmer",
      reveal: 0,
      suppressHydrationWarning: true,
      style: { display: "block", ...style } as Record<string, string>,
    },
    children,
  );
}
