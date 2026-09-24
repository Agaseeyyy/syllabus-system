"use client";

import { useEffect, useState } from "react";

// Docked panels only fit on large screens; below lg (1024px) the sections
// sidebar opens as an overlay Sheet, below xl (1280px) the AI panel does,
// and below 2xl (1536px) the split preview does — a usable sidebar +
// editor + preview three-pane needs that much width. Sheets must not
// render before the breakpoint is known: server render has no matchMedia,
// and an open Radix dialog during hydration breaks the tree.
export function useDraftPanelLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isSplitPreviewOpen, setIsSplitPreviewOpen] = useState(false);
  const [isAiPanelOpen, setIsAiPanelOpen] = useState(false);
  const [isWideLayout, setIsWideLayout] = useState(false);
  const [isSidebarDocked, setIsSidebarDocked] = useState(false);
  const [isPreviewDocked, setIsPreviewDocked] = useState(false);
  const [panelsMounted, setPanelsMounted] = useState(false);

  useEffect(() => {
    const xl = window.matchMedia("(min-width: 1280px)");
    const lg = window.matchMedia("(min-width: 1024px)");
    const xxl = window.matchMedia("(min-width: 1536px)");
    const onChange = () => {
      setIsWideLayout(xl.matches);
      setIsSidebarDocked(lg.matches);
      setIsPreviewDocked(xxl.matches);
      setIsSidebarOpen(lg.matches);
      setPanelsMounted(true);
    };
    onChange();
    xl.addEventListener("change", onChange);
    lg.addEventListener("change", onChange);
    xxl.addEventListener("change", onChange);
    return () => {
      xl.removeEventListener("change", onChange);
      lg.removeEventListener("change", onChange);
      xxl.removeEventListener("change", onChange);
    };
  }, []);

  return {
    isSidebarOpen,
    setIsSidebarOpen,
    isSplitPreviewOpen,
    setIsSplitPreviewOpen,
    isAiPanelOpen,
    setIsAiPanelOpen,
    isWideLayout,
    isSidebarDocked,
    isPreviewDocked,
    panelsMounted,
  };
}
