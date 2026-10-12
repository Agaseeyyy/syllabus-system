"use strict";

const parse5 = require("parse5");
const { z } = require("zod");
const { AppError } = require("../../../shared/utils/AppError");
const { richtextNodes, applyRichtextEdits, appendListItemsAtNode } = require("./richtext-edit");
const { applyRubricStructureEdit } = require("./rubric-structure-edit");

function contentNodes(value) {
  const sources = Array.isArray(value)
    ? value.flatMap((row, rowIndex) => Object.entries(row).filter(([field, text]) => !field.startsWith("_") && typeof text === "string").map(([field, text]) => ({ rowIndex, field, text })))
    : typeof value === "string" ? [{ rowIndex: null, field: null, text: value }] : [];
  return sources.flatMap(source => {
    const plainText = !parse5.parseFragment(source.text).childNodes.some(node => node.tagName);
    return richtextNodes(source.text, { plainText }).map(node => ({
      id: `node_${source.rowIndex ?? "section"}_${source.field ?? "text"}_${node.id}`,
      text: node.text, rowIndex: source.rowIndex, field: source.field,
      rowNumber: source.rowIndex === null ? null : source.rowIndex + 1,
      textNodeId: node.id, plainText,
      table: node.table ?? null, row: node.row ?? null, cell: node.cell ?? null,
      list: node.list ?? null,
    }));
  });
}

function applyContentEdits(value, authorization, changes) {
  if (!Array.isArray(changes?.edits) || changes.edits.length !== authorization.ranges.length) throw new Error("Return exactly the authorized content edits.");
  const nodes = new Map(contentNodes(value).map(node => [node.id, node]));
  const targets = new Map();
  authorization.ranges.forEach((range, index) => {
    const edit = changes.edits[index];
    const node = nodes.get(range.nodeId);
    if (!node || edit.nodeId !== range.nodeId || edit.findText !== range.findText || typeof edit.replaceText !== "string") throw new Error("The edit moved outside its authorized content range.");
    if (node.plainText && parse5.parseFragment(edit.replaceText).childNodes.some(child => child.tagName)) throw new Error("A plain-text edit cannot introduce HTML markup. Return plain replacement wording.");
    const key = JSON.stringify([node.rowIndex, node.field]);
    if (!targets.has(key)) targets.set(key, { node, ranges: [], edits: [] });
    const target = targets.get(key);
    target.ranges.push({ nodeId: node.textNodeId, findText: range.findText });
    target.edits.push({ nodeId: node.textNodeId, findText: range.findText, replaceText: edit.replaceText });
  });
  const result = Array.isArray(value) ? value.map(row => ({ ...row })) : value;
  for (const target of targets.values()) {
    const source = Array.isArray(value) ? value[target.node.rowIndex][target.node.field] : value;
    const text = applyRichtextEdits(source, { ranges: target.ranges, plainText: target.node.plainText }, { edits: target.edits });
    if (!Array.isArray(value)) return text;
    result[target.node.rowIndex][target.node.field] = text;
  }
  return result;
}

function applyContentTableEdit(value, authorization, changes) {
  const mode = authorization.mode === "content_table_rows" ? "html_append_criteria" : "html_append_levels";
  const source = Array.isArray(value) ? value[authorization.rowIndex]?.[authorization.field] : value;
  if (typeof source !== "string") throw new Error("The selected table source does not exist.");
  const text = applyRubricStructureEdit(source, { ...authorization, mode }, changes);
  if (!Array.isArray(value)) return text;
  return value.map((row, index) => index === authorization.rowIndex ? { ...row, [authorization.field]: text } : row);
}

function buildContentDeltaTask({ authorization, instruction, baseValue, course }) {
  const schema = z.object({ clarification: z.string().nullable(), edits: z.array(z.object({ nodeId: z.string(), findText: z.string(), replaceText: z.string() }).strict()) }).strict().superRefine((output, ctx) => {
    if (output.clarification) {
      if (output.edits.length) ctx.addIssue({ code: "custom", message: "A clarification must have no edits." });
      return;
    }
    if (output.edits.length !== authorization.ranges.length) ctx.addIssue({ code: "custom", message: `Return exactly ${authorization.ranges.length} edits.` });
    output.edits.forEach((edit, index) => {
      const target = authorization.ranges[index];
      if (edit.nodeId !== target?.nodeId || edit.findText !== target?.findText) ctx.addIssue({ code: "custom", message: "Copy the authorized nodeId and findText exactly." });
    });
  });
  const responseShape = { clarification: null, edits: authorization.ranges.map(range => ({ ...range, replaceText: "replacement text only" })) };
  return {
    zodSchema: schema,
    prompt: `OUTPUT JSON SHAPE (no extra keys):\n${JSON.stringify(responseShape, null, 2)}\n` + JSON.stringify({
      instruction, course, context: contentNodes(baseValue),
      rules: [
        "Revise only the requested text ranges. These can be within any section, row, or field. Preserve all surrounding wording, facts, counts, and formatting.",
        "A replacement for a substring must not repeat the containing node's unchanged prefix or suffix. Return plain text, never HTML.",
        "Use exact replacement wording when supplied by the instructor. Do not invent required counts or thresholds.",
        "If the chosen location does not match the instruction, return clarification and an empty edits array. Do not justify an arbitrary choice.",
      ],
    }),
    changes: output => ({ edits: output.edits }),
    ground: output => {
      if (output.clarification) {
        const error = new AppError(output.clarification, 422);
        error.requiresClarification = true;
        throw error;
      }
      const nodes = new Map(contentNodes(baseValue).map(node => [node.id, node.text]));
      const errors = [];
      if (output.edits.every(edit => edit.findText === edit.replaceText)) errors.push("The proposed content is unchanged. Produce the requested revision.");
      for (const edit of output.edits) {
        const text = nodes.get(edit.nodeId);
        const index = text.indexOf(edit.findText);
        const prefix = text.slice(0, index).trim();
        const suffix = text.slice(index + edit.findText.length).trim();
        if ((prefix.length > 8 && edit.replaceText.includes(prefix)) || (suffix.length > 8 && edit.replaceText.includes(suffix))) errors.push("Return only replacement text without repeating the unchanged prefix or suffix.");
      }
      return { changes: { edits: output.edits }, error: errors.length ? errors : null };
    },
  };
}

function applyContentListAppend(value, authorization, changes) {
  const node = contentNodes(value).find(node => node.id === authorization.insertionNodeId);
  if (!node) throw new Error("The authorized list anchor no longer exists.");
  const source = Array.isArray(value) ? value[node.rowIndex][node.field] : value;
  const items = changes.citations ?? (typeof changes === "string" ? [changes] : changes.items);
  if (!Array.isArray(items) || !items.length) throw new Error("List additions must contain new entries.");
  const text = appendListItemsAtNode(source, node.textNodeId, items);
  if (!Array.isArray(value)) return text;
  return value.map((row, index) => index === node.rowIndex ? { ...row, [node.field]: text } : row);
}

module.exports = { contentNodes, applyContentEdits, applyContentTableEdit, applyContentListAppend, buildContentDeltaTask };
