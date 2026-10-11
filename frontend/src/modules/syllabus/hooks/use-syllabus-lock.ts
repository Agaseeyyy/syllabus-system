"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { toast } from "sonner";
import { authClient } from "@/shared/lib/auth/auth-client";

export type FieldLockInfo = {
  userId: string;
  userName: string;
  expiresAt: number;
};

type UseSyllabusLockOptions = {
  syllabusId: string;
  readOnly?: boolean;
  onRemoteUpdate?: (
    contents: Record<string, unknown>,
    updatedBy?: string,
    updatedAt?: string,
  ) => void;
  onRemoteFieldUpdate?: (
    fieldKey: string,
    value: unknown,
    updatedBy?: string,
    updatedAt?: string,
  ) => void;
};

const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

export function useSyllabusLock({
  syllabusId,
  readOnly = false,
  onRemoteUpdate,
  onRemoteFieldUpdate,
}: UseSyllabusLockOptions) {
  const { data: session } = authClient.useSession();
  const currentUserId = session?.user?.id;
  const currentUserName = session?.user?.name || "Instructor";

  // Map of fieldKey -> FieldLockInfo
  const [fieldLocks, setFieldLocks] = useState<Record<string, FieldLockInfo>>({});
  const activeLockedFieldRef = useRef<string | null>(null);

  // Document-level fallback
  const [isLockedByOther, setIsLockedByOther] = useState(false);
  const [docLockedBy, setDocLockedBy] = useState<{ userId: string; userName: string } | null>(null);

  const fieldHeartbeatRef = useRef<NodeJS.Timeout | null>(null);
  const inactivityTimerRef = useRef<NodeJS.Timeout | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const onRemoteUpdateRef = useRef(onRemoteUpdate);
  const onRemoteFieldUpdateRef = useRef(onRemoteFieldUpdate);
  useEffect(() => {
    onRemoteUpdateRef.current = onRemoteUpdate;
    onRemoteFieldUpdateRef.current = onRemoteFieldUpdate;
  }, [onRemoteUpdate, onRemoteFieldUpdate]);

  /**
   * Acquire or renew a lock on a specific field/section.
   */
  const lockField = useCallback(
    async (fieldKey: string) => {
      if (readOnly || !syllabusId || !fieldKey || !currentUserId) return;

      // If switching to a different field, unlock the previous one
      if (activeLockedFieldRef.current && activeLockedFieldRef.current !== fieldKey) {
        const prev = activeLockedFieldRef.current;
        fetch(`/api/v1/syllabus/${syllabusId}/field-lock`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fieldKey: prev }),
          keepalive: true,
        }).catch(() => {});
      }

      activeLockedFieldRef.current = fieldKey;

      try {
        const res = await fetch(`/api/v1/syllabus/${syllabusId}/field-lock`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fieldKey }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.acquired) {
            setFieldLocks((prev) => {
              const next = { ...prev };
              delete next[fieldKey]; // owned by self
              return next;
            });
          } else if (data.lockedBy && data.lockedBy.userId !== currentUserId) {
            setFieldLocks((prev) => ({ ...prev, [fieldKey]: data.lockedBy }));
          }
        }
      } catch (_) {}
    },
    [syllabusId, readOnly, currentUserId],
  );

  /**
   * Explicitly release lock on a field/section.
   */
  const unlockField = useCallback(
    (fieldKey?: string) => {
      const target = fieldKey || activeLockedFieldRef.current;
      if (!syllabusId || !target) return;

      if (activeLockedFieldRef.current === target) {
        activeLockedFieldRef.current = null;
      }

      try {
        fetch(`/api/v1/syllabus/${syllabusId}/field-lock`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fieldKey: target }),
          keepalive: true,
        }).catch(() => {});
      } catch (_) {}
    },
    [syllabusId],
  );

  // Connect SSE with visibility awareness and inactivity guard
  useEffect(() => {
    if (!syllabusId) return;

    function connectSSE() {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }

      const es = new EventSource(`/api/v1/syllabus/${syllabusId}/events`);
      eventSourceRef.current = es;

      es.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);

          if (payload.type === "INITIAL_FIELD_LOCKS") {
            const rawLocks = (payload.locks || {}) as Record<string, FieldLockInfo>;
            const filtered: Record<string, FieldLockInfo> = {};
            for (const [key, lock] of Object.entries(rawLocks)) {
              if (lock.userId !== currentUserId) {
                filtered[key] = lock;
              }
            }
            setFieldLocks(filtered);
          } else if (payload.type === "FIELD_LOCK_CHANGED") {
            const { fieldKey, isLocked, lockedBy } = payload;
            setFieldLocks((prev) => {
              const next = { ...prev };
              if (isLocked && lockedBy && lockedBy.userId !== currentUserId) {
                next[fieldKey] = lockedBy;
              } else {
                delete next[fieldKey];
              }
              return next;
            });
          } else if (payload.type === "FIELD_SAVED") {
            const { fieldKey, value, updatedBy, updatedAt } = payload;
            if (updatedBy !== currentUserName) {
              const sectionName = fieldKey.replace(/_/g, " ").replace(/^show /, "");
              toast.info(`"${sectionName}" updated by ${updatedBy}.`);
              onRemoteFieldUpdateRef.current?.(fieldKey, value, updatedBy, updatedAt);
            }
          } else if (payload.type === "LOCK_CHANGED") {
            if (payload.isLocked && payload.lockedBy) {
              if (payload.lockedBy.userId !== currentUserId) {
                setIsLockedByOther(true);
                setDocLockedBy(payload.lockedBy);
              } else {
                setIsLockedByOther(false);
                setDocLockedBy(null);
              }
            } else {
              setIsLockedByOther(false);
              setDocLockedBy(null);
            }
          } else if (payload.type === "SYLLABUS_SAVED") {
            if (payload.contents && payload.updatedBy !== currentUserName) {
              toast.info(`Syllabus updated by ${payload.updatedBy}.`);
              onRemoteUpdateRef.current?.(payload.contents, payload.updatedBy, payload.updatedAt);
            }
          }
        } catch (_) {}
      };
    }

    function disconnectSSE() {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    }

    connectSSE();

    // Reset inactivity timer on user interaction
    function resetInactivityTimer() {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = setTimeout(() => {
        // Inactivity timeout reached: disconnect SSE and release active lock
        disconnectSSE();
        if (activeLockedFieldRef.current) {
          unlockField(activeLockedFieldRef.current);
        }
      }, INACTIVITY_TIMEOUT_MS);

      // If SSE was disconnected due to inactivity, reconnect on new activity
      if (!eventSourceRef.current && document.visibilityState === "visible") {
        connectSSE();
      }
    }

    // Tab visibility handling: pause when hidden, reconnect when visible
    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        disconnectSSE();
        if (activeLockedFieldRef.current) {
          unlockField(activeLockedFieldRef.current);
        }
      } else if (document.visibilityState === "visible") {
        connectSSE();
        if (activeLockedFieldRef.current) {
          lockField(activeLockedFieldRef.current);
        }
      }
    }

    const activityEvents = ["mousemove", "keydown", "click", "touchstart"];
    activityEvents.forEach((ev) => window.addEventListener(ev, resetInactivityTimer, { passive: true }));
    document.addEventListener("visibilitychange", handleVisibilityChange);
    resetInactivityTimer();

    return () => {
      disconnectSSE();
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      activityEvents.forEach((ev) => window.removeEventListener(ev, resetInactivityTimer));
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [syllabusId, currentUserId, currentUserName, lockField, unlockField]);

  // Field lock heartbeat every 15s.
  // Channel 2 (client REST) by design: lease/acquire/release heartbeats are
  // high-frequency abortable UI-state calls; Server Actions dispatch
  // sequentially per client and cannot be aborted.
  useEffect(() => {
    if (readOnly || !syllabusId || !currentUserId) return;

    fieldHeartbeatRef.current = setInterval(() => {
      const currentField = activeLockedFieldRef.current;
      if (currentField && document.visibilityState === "visible") {
        fetch(`/api/v1/syllabus/${syllabusId}/field-lock`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fieldKey: currentField }),
        }).catch(() => {});
      }
    }, 15000);

    const handleBeforeUnload = () => {
      if (activeLockedFieldRef.current) {
        unlockField(activeLockedFieldRef.current);
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      if (fieldHeartbeatRef.current) clearInterval(fieldHeartbeatRef.current);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (activeLockedFieldRef.current) {
        unlockField(activeLockedFieldRef.current);
      }
    };
  }, [syllabusId, readOnly, currentUserId, unlockField]);

  const isFieldLockedByOther = useCallback(
    (fieldKey: string) => {
      const lock = fieldLocks[fieldKey];
      return Boolean(lock && lock.userId !== currentUserId);
    },
    [fieldLocks, currentUserId],
  );

  const getFieldLockedByName = useCallback(
    (fieldKey: string) => {
      return fieldLocks[fieldKey]?.userName || "another instructor";
    },
    [fieldLocks],
  );

  return {
    fieldLocks,
    activeLockedFieldRef,
    isFieldLockedByOther,
    getFieldLockedByName,
    lockField,
    unlockField,
    isDocLockedByOther: isLockedByOther,
    docLockedByName: docLockedBy?.userName || "another instructor",
  };
}
