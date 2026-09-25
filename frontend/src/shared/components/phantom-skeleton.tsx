'use client';

import type { ReactNode } from 'react';

interface PhantomSkeletonProps {
  children: ReactNode;
  loading?: boolean;
}

export function PhantomSkeleton({
  children,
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
      class="block"
    >
      {children}
    </phantom-ui>
  );
}
