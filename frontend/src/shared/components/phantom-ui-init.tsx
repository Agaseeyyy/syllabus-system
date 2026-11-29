"use client";

import { useEffect } from "react";

export function PhantomUiInit() {
  // Register the element only after hydration. Upgrading it earlier lets its
  // connectedCallback set `inert` on slotted children before React hydrates
  // them, which React reports as an attribute mismatch.
  useEffect(() => {
    void import("@aejkatappaja/phantom-ui");
  }, []);

  return null;
}
