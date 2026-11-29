"use client";

import { useEffect } from "react";

export function PhantomUiInit() {
  // Register the element only after the document has loaded. Upgrading it
  // earlier lets its connectedCallback set `inert` on slotted children before
  // React hydrates them (streamed layouts hydrate after the shell).
  useEffect(() => {
    const register = () => {
      requestAnimationFrame(() => {
        void import("@aejkatappaja/phantom-ui");
      });
    };

    if (document.readyState === "complete") {
      register();
      return;
    }

    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
