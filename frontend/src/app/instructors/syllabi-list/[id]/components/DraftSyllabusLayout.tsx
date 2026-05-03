"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { DraftHeader } from "./DraftHeader";
import {
  SyllabusStructureSidebar,
  SyllabusStructureSidebarContent,
} from "./SyllabusStructureSidebar";
import { SyllabusDocumentCanvas } from "./BlockCanvas";
import { AICopilotPanel } from "./AICopilotPanel";

import type { SyllabusBlock, SidebarGroup } from "../types";
import { flattenSidebarSectionIds } from "@/utils/syllabus.utils";

const READER_LINE_INSET_PX = 72;

export function DraftSyllabusLayout({
  syllabi,
}: {
  syllabi: Record<string, unknown>;
}) {
  return (
    <Suspense fallback={<DraftSyllabusLayoutFallback />}>
      <DraftSyllabusLayoutInner syllabi={syllabi} />
    </Suspense>
  );
}

function DraftSyllabusLayoutFallback() {
  return (
    <div className="flex h-svh flex-col items-center justify-center bg-background text-sm text-muted-foreground">
      Loading syllabus…
    </div>
  );
}

function pickSectionAboveReaderLine(
  root: HTMLElement,
  order: string[],
  refs: Record<string, HTMLElement | null>,
) {
  if (order.length === 0) return "";
  const rootRect = root.getBoundingClientRect();
  const lineY = rootRect.top + READER_LINE_INSET_PX;

  let chosen = order[0];
  for (const id of order) {
    const el = refs[id];
    if (!el) continue;
    if (el.getBoundingClientRect().top <= lineY) chosen = id;
  }
  return chosen;
}

function DraftSyllabusLayoutInner({
  syllabi,
}: {
  syllabi: Record<string, unknown>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const contents = syllabi.contents as Record<string, unknown>;

  const [groups, setGroups] = useState(
    syllabi.contentsSidebar as SidebarGroup[],
  );
  const [blocks, setBlocks] = useState(contents);

  const sectionOrder = useMemo(
    () => flattenSidebarSectionIds(groups),
    [groups],
  );

  const validSectionIds = useMemo(
    () => new Set(sectionOrder),
    [sectionOrder],
  );

  const sectionOrderKey = useMemo(
    () => sectionOrder.join("\0"),
    [sectionOrder],
  );

  const sectionOrderRef = useRef(sectionOrder);
  sectionOrderRef.current = sectionOrder;

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const setSectionNode = useCallback((id: string, node: HTMLElement | null) => {
    sectionRefs.current[id] = node;
  }, []);

  const [scrollViewport, setScrollViewport] = useState<HTMLElement | null>(null);
  const assignScrollViewport = useCallback((node: HTMLElement | null) => {
    setScrollViewport((prev) => (prev === node ? prev : node));
  }, []);

  const resolvedSectionId = useMemo(() => {
    const param = searchParams.get("section");
    if (param && validSectionIds.has(param)) {
      return param;
    }
    return sectionOrder[0] ?? "";
  }, [searchParams, sectionOrder, validSectionIds]);

  /** Drop unknown ?section values so refresh and shared links resolve consistently */
  useEffect(() => {
    const param = searchParams.get("section");
    if (!param) return;
    if (validSectionIds.has(param)) return;
    const fallback = sectionOrder[0];
    if (!fallback) return;
    const next = new URLSearchParams(searchParams.toString());
    next.set("section", fallback);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }, [
    pathname,
    router,
    searchParams,
    sectionOrder,
    validSectionIds,
  ]);

  /** Restore scroll position on route/sidebar shape change — not triggered by spy-driven query updates alone */
  useEffect(() => {
    const order = sectionOrderRef.current;
    if (order.length === 0) return;

    const validIds = new Set(order);
    const param =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("section")
        : null;
    const target =
      param && validIds.has(param) ? param : (order[0] ?? "");

    let cancelled = false;
    const scroll = () => {
      sectionRefs.current[target]?.scrollIntoView({
        behavior: "auto",
        block: "start",
      });
    };

    requestAnimationFrame(() => {
      if (!cancelled) scroll();
      requestAnimationFrame(() => {
        if (!cancelled) scroll();
      });
    });

    const t = window.setTimeout(scroll, 50);
    const t2 = window.setTimeout(scroll, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(t);
      window.clearTimeout(t2);
    };
  }, [pathname, sectionOrderKey]);

  /** Debounced scroll-spy sync to ?section */
  useEffect(() => {
    const order = sectionOrderRef.current;
    if (scrollViewport === null || order.length === 0) return undefined;

    const viewport = scrollViewport;

    const URL_DEBOUNCE_MS = 120;

    let rafId = 0;
    let debounceId = 0;

    function sectionAtReaderLine(root: HTMLElement): string {
      return pickSectionAboveReaderLine(
        root,
        sectionOrderRef.current,
        sectionRefs.current,
      );
    }

    function scheduleUrlSync() {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        window.clearTimeout(debounceId);
        debounceId = window.setTimeout(() => {
          const nextId = sectionAtReaderLine(viewport);
          const current = new URLSearchParams(window.location.search).get(
            "section",
          );
          const validIds = new Set(sectionOrderRef.current);
          if (!validIds.has(nextId) || current === nextId) return;

          const qs = new URLSearchParams(window.location.search);
          qs.set("section", nextId);
          router.replace(`${pathname}?${qs.toString()}`, { scroll: false });
        }, URL_DEBOUNCE_MS);
      });
    }

    const observer = new IntersectionObserver(scheduleUrlSync, {
      root: viewport,
      rootMargin: "-64px 0px -60% 0px",
      threshold: [0, 0.01, 0.25, 0.5, 0.75, 1],
    });

    function observeHeadings() {
      observer.disconnect();
      for (const id of sectionOrderRef.current) {
        const el = sectionRefs.current[id];
        if (el) observer.observe(el);
      }
    }

    viewport.addEventListener("scroll", scheduleUrlSync, { passive: true });
    const resizeObserver = new ResizeObserver(scheduleUrlSync);
    resizeObserver.observe(viewport);

    observeHeadings();
    requestAnimationFrame(observeHeadings);
    window.setTimeout(observeHeadings, 100);

    scheduleUrlSync();

    return () => {
      viewport.removeEventListener("scroll", scheduleUrlSync);
      observer.disconnect();
      resizeObserver.disconnect();
      cancelAnimationFrame(rafId);
      window.clearTimeout(debounceId);
    };
  }, [pathname, router, scrollViewport, sectionOrderKey]);

  function navigateToSection(sectionId: string) {
    if (!validSectionIds.has(sectionId)) return;

    const next = new URLSearchParams(searchParams.toString());
    next.set("section", sectionId);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });

    queueMicrotask(() => {
      sectionRefs.current[sectionId]?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  }

  function handleBlockUpdate(id: string, updated: SyllabusBlock) {
    setBlocks((prev) => ({ ...prev, [id]: updated }));
    setGroups((prev) =>
      prev.map((g) => ({
        ...g,
        items: g.items.map((item) =>
          item.id === id && item.status === "empty"
            ? { ...item, status: "active" as const }
            : item,
        ),
      })),
    );
  }

  function handleInject(text: string) {
    const activeId = resolvedSectionId || sectionOrder[0] || "";
    const blockRecord = blocks[activeId];
    if (!blockRecord || typeof blockRecord !== "object" || blockRecord === null) {
      return;
    }
    const block = blockRecord as Record<string, unknown>;
    const kind = block.kind;
    if (kind === "list") {
      const items = [...((block.items as string[]) ?? [])];
      handleBlockUpdate(activeId, {
        ...block,
        items: [...items, text],
      } as SyllabusBlock);
    } else if (kind === "fields") {
      const rawFields = block.fields as {
        type: string;
        key: string;
        value: string;
        label: string;
      }[];
      const idx =
        rawFields?.map((f) => f.type).lastIndexOf("multiline") ?? -1;
      if (idx === -1) return;

      handleBlockUpdate(activeId, {
        ...block,
        fields: rawFields.map((f, i) =>
          i === idx ? { ...f, value: f.value ? `${f.value}\n${text}` : text } : f,
        ),
      } as SyllabusBlock);
    }
  }

  const structureSidebarNav = {
    groups,
    activeId: resolvedSectionId,
    onNavigate: navigateToSection,
  };

  return (
    <motion.div
      className="flex h-svh flex-col overflow-hidden bg-background"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
    >
      <motion.div
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
      >
        <DraftHeader
          sidebarContent={
            <SyllabusStructureSidebarContent {...structureSidebarNav} />
          }
          course={syllabi.course as Record<string, string>}
        />
      </motion.div>

      <div className="flex min-h-0 flex-1 overflow-hidden bg-muted/40">
        <motion.div
          initial={{ x: -32, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.05, ease: "easeOut" }}
          className="flex"
        >
          <SyllabusStructureSidebar {...structureSidebarNav} />
        </motion.div>

        <SyllabusDocumentCanvas
          sectionOrder={sectionOrder}
          blocks={blocks}
          onUpdate={handleBlockUpdate as (id: string, b: Record<string, unknown>) => void}
          setSectionNode={setSectionNode}
          reportScrollViewport={assignScrollViewport}
        />

        <motion.div
          initial={{ x: 32, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.1, ease: "easeOut" }}
          className="flex"
        >
          <AICopilotPanel onInject={handleInject} />
        </motion.div>
      </div>
    </motion.div>
  );
}
