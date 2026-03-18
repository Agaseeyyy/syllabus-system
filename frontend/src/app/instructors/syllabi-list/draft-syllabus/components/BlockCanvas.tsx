"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { Lock, Plus, Trash2 } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  SyllabusBlock,
  LockedBlock,
  FieldBlock,
  ListBlock,
  TableBlock,
  ApprovalBlock,
} from "../types";
import { staggerContainer, cardItem, fadeSlideUp } from "@/lib/animations";

// ─── Locked Block ─────────────────────────────────────────────────────────────

function LockedBlockView({ block }: { block: LockedBlock }) {
  const items = block.content.split("\n").filter(Boolean);
  return (
    <motion.div
      className="space-y-3"
      variants={fadeSlideUp}
      initial="hidden"
      animate="visible"
    >
      <div className="flex items-center gap-2">
        <Lock className="size-3.5 text-muted-foreground shrink-0" />
        <span className="text-xs text-muted-foreground font-medium">
          Locked — set by institution
        </span>
      </div>
      {block.variant === "paragraph" ? (
        <p className="text-sm text-foreground leading-relaxed bg-muted/40 rounded-lg p-4 border border-border">
          {block.content}
        </p>
      ) : (
        <ul className="space-y-1.5 bg-muted/40 rounded-lg p-4 border border-border">
          {items.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-foreground">
              <span className="mt-1.5 size-1.5 rounded-full bg-muted-foreground/60 shrink-0" />
              {item}
            </li>
          ))}
        </ul>
      )}
    </motion.div>
  );
}

// ─── Field Block ──────────────────────────────────────────────────────────────

function FieldBlockEditor({
  block,
  onChange,
}: {
  block: FieldBlock;
  onChange: (block: FieldBlock) => void;
}) {
  function updateField(key: string, value: string) {
    onChange({
      ...block,
      fields: block.fields.map((f) => (f.key === key ? { ...f, value } : f)),
    });
  }

  return (
    <motion.div
      className="space-y-4"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      {block.fields.map((field) => (
        <motion.div key={field.key} variants={cardItem} className="space-y-1.5">
          <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            {field.label}
          </Label>
          {field.type === "multiline" ? (
            <Textarea
              value={field.value}
              onChange={(e) => updateField(field.key, e.target.value)}
              rows={3}
              className="text-sm resize-none"
              placeholder={`Enter ${field.label.toLowerCase()}…`}
            />
          ) : (
            <Input
              type={field.type === "number" ? "number" : "text"}
              value={field.value}
              onChange={(e) => updateField(field.key, e.target.value)}
              className="text-sm"
              placeholder={`Enter ${field.label.toLowerCase()}…`}
            />
          )}
        </motion.div>
      ))}
    </motion.div>
  );
}

// ─── List Block ───────────────────────────────────────────────────────────────

function ListBlockEditor({
  block,
  onChange,
}: {
  block: ListBlock;
  onChange: (block: ListBlock) => void;
}) {
  function updateItem(index: number, value: string) {
    const items = [...block.items];
    items[index] = value;
    onChange({ ...block, items });
  }

  function addItem() {
    onChange({ ...block, items: [...block.items, ""] });
  }

  function removeItem(index: number) {
    onChange({ ...block, items: block.items.filter((_, i) => i !== index) });
  }

  return (
    <div className="space-y-2">
      <AnimatePresence initial={false}>
        {block.items.map((item, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="flex items-center gap-2 overflow-hidden"
          >
            <span className="text-xs text-muted-foreground w-5 shrink-0 text-right font-mono">
              {block.ordered ? `${i + 1}.` : "•"}
            </span>
            <Input
              value={item}
              onChange={(e) => updateItem(i, e.target.value)}
              className="text-sm flex-1"
              placeholder="Enter item…"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addItem();
                }
              }}
            />
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-destructive shrink-0 cursor-pointer"
              onClick={() => removeItem(i)}
              disabled={block.items.length === 1}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </motion.div>
        ))}
      </AnimatePresence>
      <motion.div whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}>
        <Button
          variant="outline"
          size="sm"
          className="w-full mt-2 gap-1.5 text-xs border-dashed cursor-pointer"
          onClick={addItem}
        >
          <Plus className="size-3.5" />
          Add item
        </Button>
      </motion.div>
    </div>
  );
}

// ─── Table Block ──────────────────────────────────────────────────────────────

function TableBlockEditor({
  block,
  onChange,
}: {
  block: TableBlock;
  onChange: (block: TableBlock) => void;
}) {
  function updateCell(rowIndex: number, colIndex: number, value: string) {
    const rows = block.rows.map((r) => [...r]);
    rows[rowIndex][colIndex] = value;
    onChange({ ...block, rows });
  }

  function addRow() {
    onChange({ ...block, rows: [...block.rows, block.columns.map(() => "")] });
  }

  function removeRow(rowIndex: number) {
    onChange({ ...block, rows: block.rows.filter((_, i) => i !== rowIndex) });
  }

  return (
    <motion.div
      className="space-y-3"
      variants={fadeSlideUp}
      initial="hidden"
      animate="visible"
    >
      <div className="rounded-lg border border-border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              {block.columns.map((col, i) => (
                <TableHead
                  key={i}
                  className="text-xs font-semibold text-foreground py-2 px-3 whitespace-nowrap"
                >
                  {col}
                </TableHead>
              ))}
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            <AnimatePresence initial={false}>
              {block.rows.map((row, ri) => (
                <motion.tr
                  key={ri}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="align-top border-b border-border"
                >
                  {row.map((cell, ci) => (
                    <TableCell key={ci} className="p-1.5">
                      <Textarea
                        value={cell}
                        onChange={(e) => updateCell(ri, ci, e.target.value)}
                        rows={2}
                        className="text-xs resize-none min-w-20 border-0 shadow-none focus-visible:ring-1 bg-transparent p-1"
                        placeholder="—"
                      />
                    </TableCell>
                  ))}
                  <TableCell className="p-1.5 w-10">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-destructive cursor-pointer"
                      onClick={() => removeRow(ri)}
                      disabled={block.rows.length === 1}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </TableCell>
                </motion.tr>
              ))}
            </AnimatePresence>
          </TableBody>
        </Table>
      </div>
      <motion.div whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}>
        <Button
          variant="outline"
          size="sm"
          className="w-full gap-1.5 text-xs border-dashed cursor-pointer"
          onClick={addRow}
        >
          <Plus className="size-3.5" />
          Add row
        </Button>
      </motion.div>
    </motion.div>
  );
}

// ─── Approval Block ───────────────────────────────────────────────────────────

function ApprovalBlockEditor({
  block,
  onChange,
}: {
  block: ApprovalBlock;
  onChange: (block: ApprovalBlock) => void;
}) {
  function updateField(index: number, key: "name" | "designation", value: string) {
    const fields = block.fields.map((f, i) =>
      i === index ? { ...f, [key]: value } : f,
    );
    onChange({ ...block, fields });
  }

  return (
    <motion.div
      className="grid grid-cols-1 sm:grid-cols-3 gap-4"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      {block.fields.map((f, i) => (
        <motion.div
          key={i}
          variants={cardItem}
          className="space-y-2 p-3 rounded-lg border border-border bg-muted/20"
        >
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            {f.role}
          </p>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Name</Label>
            <Input
              value={f.name}
              onChange={(e) => updateField(i, "name", e.target.value)}
              className="text-sm h-8"
              placeholder="Full name…"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Designation</Label>
            <Input
              value={f.designation}
              onChange={(e) => updateField(i, "designation", e.target.value)}
              className="text-sm h-8"
              placeholder="Title / role…"
            />
          </div>
        </motion.div>
      ))}
    </motion.div>
  );
}

// ─── Block Canvas ─────────────────────────────────────────────────────────────

export function BlockCanvas({
  blockId,
  block,
  onUpdate,
}: {
  blockId: string;
  block: SyllabusBlock;
  onUpdate: (id: string, block: SyllabusBlock) => void;
}) {
  return (
    <motion.div
      className="flex-1 flex flex-col overflow-hidden"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
    >
      <ScrollArea className="flex-1">
        <div className="px-8 py-8 max-w-4xl mx-auto space-y-6">
          <motion.div
            className="space-y-1"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <h2 className="text-xl font-bold text-foreground">{block.label}</h2>
            <Separator />
          </motion.div>

          {block.kind === "locked" && <LockedBlockView block={block} />}
          {block.kind === "fields" && (
            <FieldBlockEditor block={block} onChange={(b) => onUpdate(blockId, b)} />
          )}
          {block.kind === "list" && (
            <ListBlockEditor block={block} onChange={(b) => onUpdate(blockId, b)} />
          )}
          {block.kind === "table" && (
            <TableBlockEditor block={block} onChange={(b) => onUpdate(blockId, b)} />
          )}
          {block.kind === "approval" && (
            <ApprovalBlockEditor block={block} onChange={(b) => onUpdate(blockId, b)} />
          )}
        </div>
      </ScrollArea>
    </motion.div>
  );
}
