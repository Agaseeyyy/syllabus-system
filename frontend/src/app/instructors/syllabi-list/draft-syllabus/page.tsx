"use client";

import { useState } from "react";

import { DraftHeader } from "./components/DraftHeader";
import { SyllabusStructureSidebar } from "./components/SyllabusStructureSidebar";
import { BlockCanvas } from "./components/BlockCanvas";
import { AICopilotPanel } from "./components/AICopilotPanel";

import { INITIAL_BLOCKS, INITIAL_SIDEBAR } from "./data";
import type { SyllabusBlock, FieldBlock, SidebarGroup } from "./types";

export default function Page() {
  const [activeId, setActiveId] = useState("course_info");
  const [groups, setGroups] = useState<SidebarGroup[]>(INITIAL_SIDEBAR);
  const [blocks, setBlocks] =
    useState<Record<string, SyllabusBlock>>(INITIAL_BLOCKS);

  const activeBlock = blocks[activeId];

  function handleBlockUpdate(id: string, updated: SyllabusBlock) {
    setBlocks((prev) => ({ ...prev, [id]: updated }));
    // Mark section as "active" once it has been touched from "empty"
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

  // Inject AI suggestion text into the active block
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

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <DraftHeader />
      <div className="flex flex-1 overflow-hidden">
        <SyllabusStructureSidebar
          groups={groups}
          activeId={activeId}
          onSelect={setActiveId}
          onRenameItem={handleRenameItem}
          onRenameGroup={handleRenameGroup}
          onAddItem={handleAddItem}
        />
        {activeBlock ? (
          <BlockCanvas
            blockId={activeId}
            block={activeBlock}
            onUpdate={handleBlockUpdate}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm">
            Select a section to start editing.
          </div>
        )}
        <AICopilotPanel onInject={handleInject} />
      </div>
    </div>
  );
}
