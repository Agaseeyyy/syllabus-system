"use client";

import type { ActivityLog } from "@/modules/syllabus/actions/approval.action";

interface CommentHighlightProps {
  comment: ActivityLog;
}

export function CommentHighlight({ comment }: CommentHighlightProps) {
  const boundingRect = comment.anchorJson?.boundingRect;
  const rects = comment.anchorJson?.rects;

  if (!boundingRect) return null;

  const parts = rects?.length ? rects : [boundingRect];

  return (
    <>
      {parts.map((rect, i) => (
        <div
          key={i}
          title={comment.note ?? ""}
          className="pointer-events-auto absolute z-[1] rounded-sm cursor-pointer transition-colors"
          style={{
            position: "absolute",
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            backgroundColor: "rgba(255, 214, 102, 0.95)",
          }}
        />
      ))}
    </>
  );
}
