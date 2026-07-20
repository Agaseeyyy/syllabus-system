"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { motion } from "motion/react";

import type { WorkspaceRole } from "@/modules/review/types/workspace";
import { SyllabusDocumentViewer } from "./syllabus-document-viewer";
import { WorkspaceHeader } from "./workspace-header";
import { WorkspaceLeftPanel } from "./workspace-left-panel";
import { WorkspaceReviewFooter } from "./workspace-review-footer";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

interface WorkspaceLayoutProps {
  role: WorkspaceRole;
  /**
   * Optional override slot for the review footer. When omitted the canonical
   * `WorkspaceReviewFooter` is rendered. Pass `null` to hide it entirely.
   */
  footer?: ReactNode;
  /** Syllabus id, when the workspace is bound to a specific syllabus. */
  id?: string;
  /** Syllabus review status (e.g. PENDING, DRAFT, REVISION, APPROVED). */
  status?: string;
  /** Bound syllabus, rendered by the document viewer. */
  syllabi?: SyllabusDraft;
}

export function WorkspaceLayout({
  role,
  footer,
  id,
  status,
  syllabi,
}: WorkspaceLayoutProps) {
  const [checkedItems, setCheckedItems] = useState<string[]>([]);
  const [rejectReason, setRejectReason] = useState("");

  function toggleItem(id: string) {
    setCheckedItems((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );
  }

  const checkedCount = checkedItems.length;
  const panelProps = {
    role,
    checkedItems,
    rejectReason,
    onToggleItem: toggleItem,
    onRejectReasonChange: setRejectReason,
    id,
    status,
  };
  const renderFooter = footer === undefined ? role === "program-chair" : footer !== null;

  return (
    <motion.div
      className="flex h-svh flex-col overflow-hidden bg-background"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
    >
      {/* Top bar slides down */}
      <motion.div
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
      >
        {/* Header receives panel state so the mobile Sheet can share the same state */}
        <WorkspaceHeader {...panelProps} />
      </motion.div>

      <div className="flex flex-1 overflow-hidden">
        {/* Desktop left panel slides in from left — hidden on mobile */}
        <motion.div
          initial={{ x: -32, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.05, ease: "easeOut" }}
          className="flex"
        >
          <WorkspaceLeftPanel {...panelProps} />
        </motion.div>

        {/* Document viewer slides in from right */}
        <motion.div
          initial={{ x: 32, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.1, ease: "easeOut" }}
          className="flex min-w-0 flex-1 overflow-hidden"
        >
          <SyllabusDocumentViewer syllabi={syllabi} />
        </motion.div>
      </div>

      {renderFooter ? (
        <motion.div
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.12, ease: "easeOut" }}
          className="sticky bottom-0 border-t border-border/70 bg-card px-4 py-3"
        >
          {footer !== undefined ? footer : <WorkspaceReviewFooter checkedCount={checkedCount} />}
        </motion.div>
      ) : null}
    </motion.div>
  );
}
