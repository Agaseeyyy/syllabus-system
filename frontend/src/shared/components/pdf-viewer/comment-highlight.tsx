"use client";

import type { PdfComment } from "@/shared/types/approval";

/** Maximum number of rects rendered per comment. Beyond this the rect
 * normalization has clearly produced garbage, so collapse to the single
 * bounding rect to avoid flooding the page with highlight strips. */
const MAX_HIGHLIGHT_RECTS = 6;

interface CommentHighlightProps {
  comment: PdfComment;
  /** Interactive highlights receive clicks; pending/draft highlights don't. */
  interactive?: boolean;
  scale?: number;
}

export function CommentHighlight({
  comment,
  interactive = true,
  scale = 1,
}: CommentHighlightProps) {
  const boundingRect = comment.anchorJson?.boundingRect;
  const rects = comment.anchorJson?.rects;

  if (!boundingRect) return null;

  const parts =
    rects && rects.length <= MAX_HIGHLIGHT_RECTS ? rects : [boundingRect];

  return (
    <>
      {parts.map((rect, i) => (
        <div
          key={i}
          id={comment.id ? `comment-${comment.id}` : undefined}
          data-comment-highlight={comment.id ? "true" : undefined}
          title={comment.note ?? undefined}
          className={`absolute z-[1] rounded-sm ${
            interactive ? "cursor-pointer" : "pointer-events-none"
          }`}
          style={{
            position: "absolute",
            top: rect.top * scale,
            left: rect.left * scale,
            width: rect.width * scale,
            height: rect.height * scale,
            backgroundColor: "rgba(230, 177, 60, 0.3)",
            boxShadow: "inset 0 0 0 1px rgba(230, 177, 60, 0.55)",
          }}
        />
      ))}
    </>
  );
}
