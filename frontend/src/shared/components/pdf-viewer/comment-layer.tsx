"use client";

import { useEffect, useRef, useState } from "react";
import type { ActivityLog, CommentAnchor } from "@/modules/syllabus/actions/approval.action";
import { captureSelection, type SelectedTextInfo } from "./text-selection-utils";
import { CommentPopover } from "./comment-popover";
import { CommentHighlight } from "./comment-highlight";

interface CommentLayerProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  pageNumber: number;
  comments: ActivityLog[];
  enabled?: boolean;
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

    function handleMouseUp() {
      if (!container) return;
      const info = captureSelection(container);
      if (!info || info.text.length < 2) {
        // Short/collapsed selection — dismiss
        setPending(null);
        return;
      }
      setPending(info);
    }

    function handleClickOutside(e: MouseEvent) {
      if (!container) return;
      const target = e.target as HTMLElement;
      if (target.closest(".comment-popover")) return;
      if (!container.contains(target)) return;
      setPending(null);
    }

    // Use mouseup on the document so we catch selections that end outside the container
    document.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [enabled, onCommentSubmit, containerRef]);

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
      {pageComments.length > 0 && (
        <div className="comment-highlight-layer">
          {pageComments.map((comment) => (
            <CommentHighlight key={comment.id} comment={comment} />
          ))}
        </div>
      )}

      {/* Render the comment popover for the current selection */}
      {enabled && pending && (
        <CommentPopover
          selectedText={pending.text}
          pageNumber={pending.pageNumber}
          boundingRect={pending.boundingRect}
          rects={pending.rects}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
        />
      )}
    </>
  );
}
