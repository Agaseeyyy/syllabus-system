"use client";

import { useEffect, useState } from "react";
import type { CommentAnchor, PdfComment } from "@/shared/types/approval";
import { captureSelection, type SelectedTextInfo } from "./text-selection-utils";
import { CommentPopover } from "./comment-popover";
import { CommentHighlight } from "./comment-highlight";

interface CommentLayerProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  pageNumber: number;
  comments: PdfComment[];
  enabled?: boolean;
  scale?: number;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
}

/**
 * Listens for text selection via native window.getSelection() on mouseup
 * (same approach as react-pdf-highlighter-plus), then shows a popover.
 * Also renders highlight overlays for existing comments.
 */
export function CommentLayer({
  containerRef,
  pageNumber,
  comments,
  enabled = false,
  scale = 1,
  onCommentSubmit,
}: CommentLayerProps) {
  const [pending, setPending] = useState<SelectedTextInfo | null>(null);

  // Filter comments for this page
  const pageComments = comments.filter(
    (c) => c.anchorJson?.pageNumber === pageNumber && c.anchorJson?.selectedText,
  );

  useEffect(() => {
    if (!enabled || !onCommentSubmit) return;

    const container = containerRef.current;
    if (!container) return;

    function handleMouseUp(e: MouseEvent) {
      if (!container) return;
      if (!(e.target instanceof Element)) return;
      const target = e.target as HTMLElement;
      // Interacting with the popover (e.g. clicking the textarea) must not
      // dismiss it — clicking the input clears the selection, which would
      // otherwise look like a cancelled selection.
      if (target.closest(".comment-popover")) return;
      const info = captureSelection(container);
      // mouseup only ever opens the popover — it never closes it. Closing is
      // handled exclusively by handleClickOutside (mousedown), matching the
      // react-pdf-highlighter-plus lifecycle.
      if (!info || info.text.length < 2) return;
      // Rects are captured in the page's rendered (scaled) coordinate space.
      // Normalize to scale-1 so stored anchors stay zoom-independent.
      const inv = 1 / scale;
      setPending({
        ...info,
        rects: info.rects.map((r) => ({
          ...r,
          top: r.top * inv,
          left: r.left * inv,
          width: r.width * inv,
          height: r.height * inv,
        })),
        boundingRect: {
          ...info.boundingRect,
          top: info.boundingRect.top * inv,
          left: info.boundingRect.left * inv,
          width: info.boundingRect.width * inv,
          height: info.boundingRect.height * inv,
        },
      });
      // Don't try to keep the native selection alive while the popover is
      // open — focusing the input clears it anyway. The pending amber
      // highlight (rendered below) represents the selection instead.
      window.getSelection()?.removeAllRanges();
    }

    function handleClickOutside(e: MouseEvent) {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      // Keep the popover open for clicks inside it; close it for any click
      // elsewhere — other pages, viewer chrome, or outside the window. This
      // is per-layer, but the popover lives in one page container, and any
      // non-popover mousedown in any layer closes its own pending state.
      if (target.closest(".comment-popover")) return;
      setPending(null);
    }

    // Use mouseup on the document so we catch selections that end outside the container
    document.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [enabled, onCommentSubmit, containerRef, scale]);

  function handleSubmit(anchor: CommentAnchor, message: string) {
    onCommentSubmit?.(anchor, message);
    setPending(null);
  }

  function handleCancel() {
    setPending(null);
  }

  return (
    <>
      {/* Highlight layer — pointer-events: none so native selection works, multiply blend for highlighter effect */}
      {(pageComments.length > 0 || pending) && (
        <div className="comment-highlight-layer">
          {pageComments.map((comment) => (
            <CommentHighlight key={comment.id} comment={comment} scale={scale} />
          ))}
          {pending && (
            <CommentHighlight
              key="pending"
              interactive={false}
              scale={scale}
              comment={{
                id: "pending",
                note: pending.text,
                anchorJson: {
                  pageNumber: pending.pageNumber,
                  selectedText: pending.text,
                  boundingRect: pending.boundingRect,
                  rects: pending.rects,
                },
              }}
            />
          )}
        </div>
      )}

      {/* Render the comment popover for the current selection */}
      {enabled && pending && (
        <CommentPopover
          selectedText={pending.text}
          pageNumber={pending.pageNumber}
          boundingRect={pending.boundingRect}
          rects={pending.rects}
          scale={scale}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
        />
      )}
    </>
  );
}
