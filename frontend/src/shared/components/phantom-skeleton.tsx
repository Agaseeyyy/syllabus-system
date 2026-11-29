"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const emptySubscribe = () => () => {};
const getSnapshot = () => true;
const getServerSnapshot = () => false;

interface PhantomSkeletonProps {
  children: ReactNode;
  loading?: boolean;
}

export function PhantomSkeleton({
  children,
  loading = true,
}: PhantomSkeletonProps) {
  // phantom-ui 1.6 marks slotted children inert while loading. Enabling
  // `loading` before hydration mutates DOM React owns and trips its hydration
  // check, so wait for the first commit. `data-loading` keeps the
  // pre-hydration hiding rules in globals.css active until then.
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    getSnapshot,
    getServerSnapshot,
  );

  return (
    <phantom-ui
      loading={hydrated ? loading : undefined}
      data-loading={loading ? "" : undefined}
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
