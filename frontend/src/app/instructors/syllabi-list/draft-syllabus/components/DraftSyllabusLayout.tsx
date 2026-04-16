"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";

import { DraftHeader } from "./DraftHeader";
import {
  SyllabusStructureSidebar,
  SyllabusStructureSidebarContent,
} from "./SyllabusStructureSidebar";
import { BlockCanvas } from "./BlockCanvas";
import { AICopilotPanel } from "./AICopilotPanel";

import { INITIAL_BLOCKS, INITIAL_SIDEBAR } from "../data";
import type { SyllabusBlock, FieldBlock, SidebarGroup } from "../types";

// ─── Client boundary ──────────────────────────────────────────────────────────
// All state and motion live here so page.tsx stays a pure Server Component.

export function DraftSyllabusLayout() {
  const [activeId, setActiveId] = useState("course_info");
  const [groups, setGroups] = useState<SidebarGroup[]>(INITIAL_SIDEBAR);
  const [blocks, setBlocks] =
    useState<Record<string, SyllabusBlock>>(INITIAL_BLOCKS);

  const activeBlock = blocks[activeId];

  function handleBlockUpdate(id: string, updated: SyllabusBlock) {
    setBlocks((prev) => ({ ...prev, [id]: updated }));
    setGroups((prev) =>
      prev.map((g) => ({
        ...g,
        items: g.items.map((item) =>
          item.id === id && item.status === "empty"
            ? { ...item, status: "active" }
            : item,
        ),
      })),
    );
  }

  function handleInject(text: string) {
    const block = blocks[activeId];
    if (!block) return;
    if (block.kind === "list") {
      handleBlockUpdate(activeId, { ...block, items: [...block.items, text] });
    } else if (block.kind === "fields") {
      const idx = block.fields.map((f) => f.type).lastIndexOf("multiline");
      if (idx !== -1) {
        const fields = block.fields.map((f, i) =>
          i === idx
            ? { ...f, value: f.value ? `${f.value}\n${text}` : text }
            : f,
        );
        handleBlockUpdate(activeId, { ...block, fields });
      }
    }
  }

  function handleRenameItem(groupId: string, itemId: string, label: string) {
    setGroups((prev) =>
      prev.map((g) =>
        g.id !== groupId
          ? g
          : {
              ...g,
              items: g.items.map((it) =>
                it.id === itemId ? { ...it, label } : it,
              ),
            },
      ),
    );
  }

  function handleRenameGroup(groupId: string, label: string) {
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, label } : g)),
    );
  }

  function handleAddItem(groupId: string) {
    const newId = `custom_${Date.now()}`;
    setGroups((prev) =>
      prev.map((g) =>
        g.id !== groupId
          ? g
          : {
              ...g,
              items: [
                ...g.items,
                { id: newId, label: "New Section", status: "empty" },
              ],
            },
      ),
    );
    setBlocks((prev) => ({
      ...prev,
      [newId]: {
        kind: "fields",
        label: "New Section",
        fields: [
          { key: "content", label: "Content", type: "multiline", value: "" },
        ],
      } satisfies FieldBlock,
    }));
    setActiveId(newId);
  }

  const structureSidebarProps = {
    groups,
    activeId,
    onSelect: setActiveId,
    onRenameItem: handleRenameItem,
    onRenameGroup: handleRenameGroup,
    onAddItem: handleAddItem,
  };

  return (
    <motion.div
      className="flex h-svh flex-col overflow-hidden bg-background"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
    >
      {/* Header slides down */}
      <motion.div
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
      >
        <DraftHeader
          sidebarContent={
            <SyllabusStructureSidebarContent {...structureSidebarProps} />
          }
        />
      </motion.div>

      <div className="flex min-h-0 flex-1 overflow-hidden bg-muted/40">
        {/* Left sidebar slides in from left */}
        <motion.div
          initial={{ x: -32, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.05, ease: "easeOut" }}
          className="flex"
        >
          <SyllabusStructureSidebar {...structureSidebarProps} />
        </motion.div>

        {/* Canvas cross-fades on section switch */}
        <AnimatePresence mode="wait">
          {activeBlock ? (
            <BlockCanvas
              key={activeId}
              blockId={activeId}
              block={activeBlock}
              onUpdate={handleBlockUpdate}
            />
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-1 items-center justify-center text-sm text-muted-foreground"
            >
              Select a section to start editing.
            </motion.div>
          )}
        </AnimatePresence>

        {/* AI panel slides in from right */}
        <motion.div
          initial={{ x: 32, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.1, ease: "easeOut" }}
          className="flex"
        >
          <AICopilotPanel onInject={handleInject} />
        </motion.div>
      </div>
    </motion.div>
  );
}
