"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { WorkspaceHeader } from "./WorkspaceHeader";
import { WorkspaceLeftPanel } from "./WorkspaceLeftPanel";
import { SyllabusDocumentViewer } from "./SyllabusDocumentViewer";

export function WorkspaceLayout() {
  const [checkedItems, setCheckedItems] = useState<string[]>([]);
  const [rejectReason, setRejectReason] = useState("");

  function toggleItem(id: string) {
    setCheckedItems((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );
  }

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
        <WorkspaceHeader
          checkedItems={checkedItems}
          rejectReason={rejectReason}
          onToggleItem={toggleItem}
          onRejectReasonChange={setRejectReason}
        />
      </motion.div>

      <div className="flex flex-1 overflow-hidden">
        {/* Desktop left panel slides in from left — hidden on mobile */}
        <motion.div
          initial={{ x: -32, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.05, ease: "easeOut" }}
          className="flex"
        >
          <WorkspaceLeftPanel
            checkedItems={checkedItems}
            rejectReason={rejectReason}
            onToggleItem={toggleItem}
            onRejectReasonChange={setRejectReason}
          />
        </motion.div>

        {/* Document viewer slides in from right */}
        <motion.div
          initial={{ x: 32, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.1, ease: "easeOut" }}
          className="flex min-w-0 flex-1 overflow-hidden"
        >
          <SyllabusDocumentViewer />
        </motion.div>
      </div>
    </motion.div>
  );
}
