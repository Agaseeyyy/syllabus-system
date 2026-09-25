"use client";

import { useEffect, useRef, useState } from "react";
import type { CommentAnchor } from "@/shared/types/approval";
import type { SelectedRect } from "./text-selection-utils";

interface CommentPopoverProps {
  selectedText: string;
  pageNumber: number;
  boundingRect: SelectedRect;
  rects: SelectedRect[];
  scale?: number;
  onSubmit: (anchor: CommentAnchor, message: string) => void;
  onCancel: () => void;
}

/**
 * Floating comment popover positioned near the text selection.
 * Appears when the user selects text in the PDF and submits a comment.
 * Rects are normalized to scale-1; multiply by `scale` for screen position.
 */
export function CommentPopover({
  selectedText,
  pageNumber,
  boundingRect,
  rects,
  scale = 1,
  onSubmit,
  onCancel,
}: CommentPopoverProps) {
  const [message, setMessage] = useState("");
  const [position, setPosition] = useState<{ top: number; left: number }>({
    top: (boundingRect.top + boundingRect.height) * scale + 8,
    left: boundingRect.left * scale,
  });
  const popoverRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Focus the textarea with the caret at the end. The PDF selection is
  // intentionally not preserved here — the pending amber highlight in the
  // layer represents it while the popover is open.
  function focusTextarea() {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    el.setSelectionRange(len, len);
  }

  // Manual focus after a short delay — focusing synchronously on mount can
  // interfere with the selection capture that opened the popover.
  useEffect(() => {
    const timer = setTimeout(focusTextarea, 100);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!popoverRef.current) return;
    const popover = popoverRef.current;

    // Measure and clamp after paint. Deferred to a frame callback so the
    // state update does not run synchronously inside the effect commit.
    const frameId = requestAnimationFrame(() => {
      // Position below the selection
      let top = (boundingRect.top + boundingRect.height) * scale + 8;
      let left = boundingRect.left * scale;

      // Clamp to viewport
      const popoverRect = popover.getBoundingClientRect();
      if (left + 320 > window.innerWidth) {
        left = window.innerWidth - 330;
      }
      if (top + popoverRect.height > window.innerHeight) {
        top = (boundingRect.top - 8) * scale - popoverRect.height;
      }

      setPosition({ top, left: Math.max(8, left) });
    });

    return () => cancelAnimationFrame(frameId);
  }, [boundingRect, scale]);

  function handleSubmit() {
    if (!message.trim()) return;
    onSubmit(
      {
        pageNumber,
        selectedText: selectedText.trim(),
        boundingRect: { top: boundingRect.top, left: boundingRect.left, width: boundingRect.width, height: boundingRect.height, pageNumber: boundingRect.pageNumber },
        rects: rects.map((r) => ({ top: r.top, left: r.left, width: r.width, height: r.height, pageNumber: r.pageNumber })),
      },
      message.trim(),
    );
  }

  return (
    <div
      ref={popoverRef}
      className="comment-popover absolute z-50 top-(--pop-top) left-(--pop-left) w-80 rounded-lg border border-border bg-card shadow-lg p-3"
      style={
        {
          "--pop-top": `${position.top}px`,
          "--pop-left": `${position.left}px`,
        } as React.CSSProperties
      }
    >
      <p className="mb-2 line-clamp-2 text-xs italic text-muted-foreground">
        &ldquo;{selectedText}&rdquo;
        <span className="ml-1 not-italic">(p. {pageNumber})</span>
      </p>
      <textarea
        ref={textareaRef}
        placeholder="Explain the required change…"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        rows={3}
        className="w-full text-sm border border-border rounded-md bg-background px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            handleSubmit();
          }
          if (e.key === "Escape") onCancel();
        }}
      />
      <div className="mt-2 flex justify-end gap-1.5">
        <button
          onClick={onCancel}
          className="px-3 py-1 text-xs rounded-md hover:bg-muted text-muted-foreground"
        >
          Cancel
        </button>
        <button
          onClick={handleSubmit}
          disabled={!message.trim()}
          className="px-3 py-1 text-xs rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          Submit
        </button>
      </div>
    </div>
  );
}
