"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { API_BASE_URL } from "@/shared/lib/api";
import type { AppNotification } from "@/shared/types/notification";

const PAGE_SIZE = 20;
const SSE_RETRY_DELAY_MS = 15_000;

function isAppNotification(value: unknown): value is AppNotification {
  const v = value as AppNotification;
  return !!v && typeof v.id === "string" && typeof v.title === "string";
}

/**
 * Notification feed for the header bell: paginated list + unread count from
 * the API (infinite scroll via `loadMore`), live prepends over the per-user
 * SSE stream, and optimistic mark-read. `skipRef` counts server rows fetched,
 * so rows prepended by SSE between pages only resurface as duplicates (dropped
 * by id) — never as gaps. On stream errors the EventSource is dropped and
 * re-armed after a delay with a first-page refetch.
 */
export function useNotificationFeed() {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const skipRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const fetchPage = useCallback(async (offset: number) => {
    const res = await fetch(
      `${API_BASE_URL}/v1/notifications?limit=${PAGE_SIZE}&offset=${offset}`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    const json = await res.json();
    const rawItems: unknown[] = Array.isArray(json?.resources?.items)
      ? json.resources.items
      : [];
    return {
      page: rawItems.filter(isAppNotification),
      unreadCount: Number(json?.resources?.unreadCount) || 0,
      hasMore: Boolean(json?.resources?.hasMore),
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const result = await fetchPage(0);
      if (!result) return;
      setItems(result.page);
      setUnreadCount(result.unreadCount);
      setHasMore(result.hasMore);
      skipRef.current = result.page.length;
    } catch {
      // Feed stays on the last-known state; SSE or the next mount retries.
    } finally {
      setLoading(false);
    }
  }, [fetchPage]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || skipRef.current === 0) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const result = await fetchPage(skipRef.current);
      if (!result) return;
      skipRef.current += result.page.length;
      setItems((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const fresh = result.page.filter((item) => !seen.has(item.id));
        return fresh.length > 0 ? [...prev, ...fresh] : prev;
      });
      setHasMore(result.hasMore && result.page.length > 0);
    } catch {
      // Keep hasMore true so the next scroll retries.
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [fetchPage]);

  // Channel 2 (client REST) by design: realtime stream. The per-user SSE feed
  // is a persistent EventSource connection and cannot be a Server Action.
  useEffect(() => {
    if (typeof EventSource === "undefined") return;

    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      source = new EventSource(`${API_BASE_URL}/v1/notifications/stream`);
      source.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message?.type === "notification" && isAppNotification(message.payload)) {
            const payload: AppNotification = message.payload;
            setItems((prev) =>
              prev.some((item) => item.id === payload.id) ? prev : [payload, ...prev],
            );
            if (!payload.readAt) setUnreadCount((count) => count + 1);
          }
        } catch {
          // Ignore malformed frames; keepalive comments never reach onmessage.
        }
      };
      source.onerror = () => {
        source?.close();
        source = null;
        refresh();
        retryTimer = setTimeout(connect, SSE_RETRY_DELAY_MS);
      };
    };

    connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
    };
  }, [refresh]);

  const markRead = useCallback(
    (id: string) => {
      const item = items.find((candidate) => candidate.id === id);
      if (!item || item.readAt) return;
      setItems((prev) =>
        prev.map((candidate) =>
          candidate.id === id ? { ...candidate, readAt: new Date().toISOString() } : candidate,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
      fetch(`${API_BASE_URL}/v1/notifications/${id}/read`, { method: "POST" }).catch(() => {});
    },
    [items],
  );

  const markAllRead = useCallback(() => {
    setItems((prev) =>
      prev.map((item) => (item.readAt ? item : { ...item, readAt: new Date().toISOString() })),
    );
    setUnreadCount(0);
    fetch(`${API_BASE_URL}/v1/notifications/read-all`, { method: "POST" }).catch(() => {});
  }, []);

  return { items, unreadCount, loading, loadingMore, hasMore, loadMore, markRead, markAllRead };
}
