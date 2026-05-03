"use client";

import { useLayoutEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Lock, Plus, Trash2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Field,
  FieldContent,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  LockedBlock,
  FieldBlock,
  ListBlock,
  TableBlock,
  ApprovalBlock,
} from "../types";
import { staggerContainer, cardItem, fadeSlideUp } from "@/lib/animations";

// ─── Locked Block ─────────────────────────────────────────────────────────────

function LockedBlockView({ block }: { block: LockedBlock }) {
  return (
    <motion.div
      className="flex flex-col gap-3"
      variants={fadeSlideUp}
      initial="hidden"
      animate="visible"
    >
      <Alert className="border-border bg-card">
        <Lock className="text-muted-foreground" />
        <AlertTitle>Locked</AlertTitle>
        <AlertDescription>
          Set by institution and not editable here.
        </AlertDescription>
      </Alert>
      {block.variant === "paragraph" ? (
        <p className="rounded-lg border border-border bg-muted/40 p-4 text-sm leading-relaxed text-foreground">
          {block.content}
        </p>
      ) : block.variant === "list" ? (
        <ul className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/40 p-4">
          {block.content.split("\n").filter(Boolean).map((item, i) => (
            <li
              key={i}
              className="flex items-start gap-2 text-sm text-foreground"
            >
              <span className="mt-1.5 size-1.5 rounded-full bg-muted-foreground/60 shrink-0" />
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-lg border border-border overflow-hidden overflow-x-auto bg-muted/20">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                {block.columns.map((col, i) => (
                  <TableHead
                    key={i}
                    className="text-xs font-semibold text-foreground py-2 px-3 whitespace-nowrap max-w-[16rem]"
                  >
                    {col}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {block.rows.length === 0 ? (
                <TableRow className="border-b border-border">
                  <TableCell
                    colSpan={Math.max(1, block.columns.length)}
                    className="p-6 text-center text-xs text-muted-foreground"
                  >
                    No rows
                  </TableCell>
                </TableRow>
              ) : (
                block.rows.map((row, ri) => (
                  <TableRow key={ri} className="align-top border-b border-border">
                    {row.map((cell, ci) => (
                      <TableCell key={ci} className="p-2 px-3 text-xs align-top max-w-[16rem]">
                        <span className="break-words text-foreground whitespace-pre-wrap">{cell}</span>
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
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
      className="flex flex-col gap-4"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      <FieldGroup>
        {block.fields.map((field) => (
          <motion.div key={field.key} variants={cardItem}>
            <Field>
              <FieldLabel className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {field.label}
              </FieldLabel>
              <FieldContent>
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
              </FieldContent>
            </Field>
          </motion.div>
        ))}
      </FieldGroup>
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
    <div className="flex flex-col gap-2">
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
              className="text-muted-foreground hover:text-destructive shrink-0"
              onClick={() => removeItem(i)}
              disabled={block.items.length === 1}
            >
              <Trash2 />
            </Button>
          </motion.div>
        ))}
      </AnimatePresence>
      <motion.div whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}>
        <Button
          variant="outline"
          className="w-full mt-2 gap-1.5 text-xs border-dashed"
          onClick={addItem}
        >
          <Plus data-icon="inline-start" />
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
    if (block.columnLocked?.[colIndex]) return;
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
      className="flex flex-col gap-3"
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
                  <span className="inline-flex items-center gap-1.5">
                    {block.columnLocked?.[i] ? (
                      <Lock className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                    ) : null}
                    <span>{col}</span>
                  </span>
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
                    <TableCell key={ci} className="p-1.5 align-top">
                      {block.columnLocked?.[ci] ? (
                        <div className="min-h-[2.25rem] rounded-md bg-muted/40 px-2 py-1.5 text-xs leading-snug whitespace-pre-wrap break-words text-foreground">
                          {cell || "—"}
                        </div>
                      ) : (
                        <Textarea
                          value={cell ?? ""}
                          onChange={(e) => updateCell(ri, ci, e.target.value)}
                          rows={2}
                          className="text-xs resize-none min-w-20 border-0 shadow-none focus-visible:ring-1 bg-transparent p-1"
                          placeholder="—"
                        />
                      )}
                    </TableCell>
                  ))}
                  <TableCell className="p-1.5 w-10">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => removeRow(ri)}
                      disabled={block.rows.length === 1}
                    >
                      <Trash2 />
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
          className="w-full gap-1.5 text-xs border-dashed"
          onClick={addRow}
        >
          <Plus data-icon="inline-start" />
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
  function updateField(
    index: number,
    key: "name" | "designation",
    value: string,
  ) {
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
        <motion.div key={i} variants={cardItem}>
          <Card className="border-border bg-muted/20 shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {f.role}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <FieldGroup>
                <Field>
                  <FieldLabel className="text-xs text-muted-foreground">
                    Name
                  </FieldLabel>
                  <FieldContent>
                    <Input
                      value={f.name}
                      onChange={(e) => updateField(i, "name", e.target.value)}
                      className="text-sm"
                      placeholder="Full name…"
                    />
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel className="text-xs text-muted-foreground">
                    Designation
                  </FieldLabel>
                  <FieldContent>
                    <Input
                      value={f.designation}
                      onChange={(e) =>
                        updateField(i, "designation", e.target.value)
                      }
                      className="text-sm"
                      placeholder="Title / role…"
                    />
                  </FieldContent>
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>
        </motion.div>
      ))}
    </motion.div>
  );
}

// ─── Syllabus document (single scroll, one section per anchor) ────────────────

function BlockSection({
  sectionId,
  block,
  sectionRef,
  onUpdate,
}: {
  sectionId: string;
  block: Record<string, unknown>;
  sectionRef?: (node: HTMLElement | null) => void;
  onUpdate: (id: string, block: Record<string, unknown>) => void;
}) {
  return (
    <article
      ref={sectionRef}
      data-section-id={sectionId}
      className="flex scroll-mt-8 flex-col gap-6 border-b border-border/50 pb-12 last:border-b-0 last:pb-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold text-foreground">
          {block.label as string}
        </h2>
        <Separator />
      </div>

      {block.kind === "locked" && (
        <LockedBlockView block={block as LockedBlock} />
      )}
      {block.kind === "fields" && (
        <FieldBlockEditor
          block={block as FieldBlock}
          onChange={(b) => onUpdate(sectionId, b)}
        />
      )}
      {block.kind === "list" && (
        <ListBlockEditor
          block={block as ListBlock}
          onChange={(b) => onUpdate(sectionId, b)}
        />
      )}
      {block.kind === "table" && (
        <TableBlockEditor
          block={block as TableBlock}
          onChange={(b) => onUpdate(sectionId, b)}
        />
      )}
      {block.kind === "approval" && (
        <ApprovalBlockEditor
          block={block as ApprovalBlock}
          onChange={(b) => onUpdate(sectionId, b)}
        />
      )}
    </article>
  );
}

export function SyllabusDocumentCanvas({
  sectionOrder,
  blocks,
  onUpdate,
  setSectionNode,
  reportScrollViewport,
}: {
  sectionOrder: string[];
  blocks: Record<string, unknown>;
  onUpdate: (id: string, block: Record<string, unknown>) => void;
  setSectionNode: (id: string, node: HTMLElement | null) => void;
  /** Radix ScrollArea viewport; used by the layout for scroll-spy→URL sync */
  reportScrollViewport?: (viewport: HTMLElement | null) => void;
}) {
  const scrollWrapRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (reportScrollViewport == null) return undefined;

    const notify = reportScrollViewport;

    let cancelled = false;
    let frame = 0;

    function publish() {
      if (cancelled) return;
      const radixViewport = scrollWrapRef.current?.querySelector<HTMLElement>(
        '[data-slot="scroll-area-viewport"]',
      );
      notify(radixViewport ?? null);
    }

    publish();
    frame = requestAnimationFrame(publish);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      notify(null);
    };
  }, [reportScrollViewport]);

  return (
    <div
      ref={scrollWrapRef}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto flex max-w-4xl flex-col px-8 py-10">
          {sectionOrder.map((sectionId) => {
            const block = blocks[sectionId];
            if (
              block === undefined ||
              block === null ||
              typeof block !== "object" ||
              !("kind" in block)
            ) {
              return null;
            }

            return (
              <BlockSection
                key={sectionId}
                sectionId={sectionId}
                block={block as Record<string, unknown>}
                sectionRef={(node) => setSectionNode(sectionId, node)}
                onUpdate={onUpdate}
              />
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
