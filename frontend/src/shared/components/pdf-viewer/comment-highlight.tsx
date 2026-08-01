"use client";

import type { PdfComment } from "@/modules/syllabus/actions/approval.action";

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

  const parts = rects?.length ? rects : [boundingRect];

  return (
    <>
      {parts.map((rect, i) => (
        <div
          key={i}
          title={interactive ? (comment.note ?? "") : undefined}
          className={`absolute z-[1] rounded-sm transition-colors ${
            interactive ? "pointer-events-auto cursor-pointer" : "pointer-events-none"
          }`}
          style={{
            position: "absolute",
            top: rect.top * scale,
            left: rect.left * scale,
            width: rect.width * scale,
            height: rect.height * scale,
            backgroundColor: "rgba(255, 214, 102, 0.95)",
          }}
        />
      ))}
    </>
  );
}
