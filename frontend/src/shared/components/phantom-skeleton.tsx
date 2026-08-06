'use client';

import type { CSSProperties, ReactNode } from 'react';

interface PhantomSkeletonProps {
  children: ReactNode;
  style?: CSSProperties;
  loading?: boolean;
}

export function PhantomSkeleton({
  children,
  style,
  loading = true,
}: PhantomSkeletonProps) {
  return (
    <phantom-ui
      loading={loading}
      animation="shimmer"
      reveal={0.6}
      shimmer-color="rgba(122,162,247,0.40)"
      background-color="rgba(122,162,247,0.1)"
      suppressHydrationWarning
      style={{ display: 'block', ...style } as Record<string, string>}
    >
      {children}
    </phantom-ui>
  );
}
