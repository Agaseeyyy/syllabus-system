import { createRequire } from "node:module";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, expect, it } from "vitest";
import { CustomBulletList, CustomOrderedList } from "@/shared/components/forms/tiptap-custom-lists";
import { ImportedListSpacing } from "@/shared/components/forms/tiptap-imported-formatting";
import { applyListSpacing, getCurrentListSpacing } from "@/shared/components/forms/tiptap-list-spacing";
import { getImportedListDisplayOrigin } from "@/shared/utils/rich-text";

const require = createRequire(import.meta.url);
const { parseHtmlToParagraphs } = require("../../backend/src/modules/templates/builder/html-parse");
let editor: Editor;
afterEach(() => editor?.destroy());

function createEditor(content: string) {
  editor = new Editor({ extensions: [StarterKit.configure({ orderedList: false, bulletList: false, trailingNode: false }), CustomOrderedList, CustomBulletList, ImportedListSpacing], content });
  editor.commands.setTextSelection(3);
  return editor;
}

it("adjusts the current list in field coordinates without rebasing other lists", () => {
  createEditor('<ol start="2" data-list-style="alpha-upper" data-list-indent="49.65" data-list-hanging="18"><li><p>Heading</p></li></ol><ol data-list-style="decimal" data-list-indent="90" data-list-hanging="18"><li><p>Reference</p></li></ol>');
  const target = getCurrentListSpacing(editor)!;
  expect(target.marker).toBeCloseTo(0);
  expect(target.text).toBeCloseTo(18);
  expect(applyListSpacing(editor, target, 12, 30)).toBe(true);
  const nodes = editor.state.doc.children;
  expect(nodes[0].attrs.importedListindent).toBeCloseTo(61.65);
  expect(nodes[0].attrs.start).toBe(2);
  expect(nodes[1].attrs.importedListindent).toBe(90);
  expect(getImportedListDisplayOrigin(editor.getHTML())).toBeCloseTo(31.65);
  const html = editor.getHTML();
  editor.commands.setContent(html);
  expect(editor.getHTML()).toBe(html);
  editor.commands.setTextSelection(3);
  expect(getCurrentListSpacing(editor)?.marker).toBeCloseTo(12);
  const blocks = parseHtmlToParagraphs(html);
  expect(blocks[0].indentLeft).toBe(1233);
  expect(blocks[0].hangIndent).toBe(360);
});

it("keeps a moved standalone list at the chosen position after reopening", () => {
  createEditor('<ul data-list-indent="36" data-list-hanging="18"><li><p>Item</p></li></ul>');
  expect(applyListSpacing(editor, getCurrentListSpacing(editor)!, 24, 42)).toBe(true);
  editor.commands.setContent(editor.getHTML());
  expect(getCurrentListSpacing(editor)?.marker).toBe(24);
  expect(getImportedListDisplayOrigin(editor.getHTML())).toBe(18);
});

it("changes only the marker after setting both positions to 200 pt", () => {
  createEditor('<ol data-list-style="decimal"><li><p>First</p></li><li><p>Second</p></li></ol>');
  expect(applyListSpacing(editor, getCurrentListSpacing(editor)!, 200, 200)).toBe(true);
  const first = parseHtmlToParagraphs(editor.getHTML());
  expect(applyListSpacing(editor, getCurrentListSpacing(editor)!, 150, 200)).toBe(true);
  const second = parseHtmlToParagraphs(editor.getHTML());
  expect(second.map((block: { indentLeft: number }) => block.indentLeft)).toEqual(first.map((block: { indentLeft: number }) => block.indentLeft));
  expect(second.map((block: { hangIndent: number }) => block.hangIndent)).toEqual([1000, 1000]);
  editor.commands.setContent(editor.getHTML());
  editor.commands.setTextSelection(3);
  expect(getCurrentListSpacing(editor)?.marker).toBe(150);
  expect(getCurrentListSpacing(editor)?.text).toBe(200);
});

it("supports ordinary lists and undo without changing their nesting", () => {
  createEditor("<ul><li><p>Item</p></li></ul>");
  const before = editor.getHTML();
  expect(applyListSpacing(editor, getCurrentListSpacing(editor)!, 12, 30)).toBe(true);
  expect(getCurrentListSpacing(editor)?.marker).toBe(12);
  expect(editor.commands.undo()).toBe(true);
  expect(editor.getHTML()).toBe(before);
});

it("changes a nested list relative to its parent without changing parent spacing", () => {
  createEditor('<ol data-list-indent="36" data-list-hanging="18"><li><p>Parent</p><ul data-list-indent="24" data-list-hanging="12"><li><p>Child</p></li></ul></li></ol>');
  editor.state.doc.descendants((node, position) => { if (node.isText && node.text === "Child") editor.commands.setTextSelection(position); });
  const target = getCurrentListSpacing(editor)!;
  expect(target.origin).toBe(0);
  expect(applyListSpacing(editor, target, 18, 36)).toBe(true);
  expect(editor.state.doc.firstChild?.attrs.importedListindent).toBe(36);
  const blocks = parseHtmlToParagraphs(editor.getHTML());
  expect(blocks[1].indentLeft).toBe(1440);
  expect(blocks[1].hangIndent).toBe(360);
});

it.each([[24, 12], [0, -1], [0, 721], [Number.NaN, 18]])("rejects invalid spacing %s/%s", (marker, text) => {
  createEditor("<ol><li><p>Item</p></li></ol>");
  const before = editor.getHTML();
  expect(applyListSpacing(editor, getCurrentListSpacing(editor)!, marker, text)).toBe(false);
  expect(editor.getHTML()).toBe(before);
});

it("rejects stale targets and read-only editors", () => {
  createEditor("<ol><li><p>Item</p></li></ol>");
  const target = getCurrentListSpacing(editor)!;
  editor.commands.insertContent("changed");
  expect(applyListSpacing(editor, target, 0, 18)).toBe(false);
  editor.setEditable(false);
  expect(applyListSpacing(editor, getCurrentListSpacing(editor)!, 0, 18)).toBe(false);
});

it("changes nested outline numbering to decimal without changing its lettered heading", () => {
  createEditor('<ol data-list-style="alpha-upper"><li><p>Heading</p><ol data-list-style="outline"><li><p>Tool one</p></li><li><p>Tool two</p></li></ol></li></ol>');
  editor.state.doc.descendants((node, position) => { if (node.isText && node.text === "Tool one") editor.commands.setTextSelection(position); });
  expect(editor.commands.setOrderedListStyle("decimal")).toBe(true);
  expect(editor.state.doc.firstChild?.attrs.listStyle).toBe("alpha-upper");
  expect(getCurrentListSpacing(editor)?.node.attrs.listStyle).toBe("decimal");
  expect(parseHtmlToParagraphs(editor.getHTML()).map((block: { list: { style: string } }) => block.list.style)).toEqual(["alpha-upper", "decimal", "decimal"]);
});

it("retains decimal numbering after toggling off/on and nesting tools under a heading", () => {
  createEditor('<ol data-list-style="alpha-upper"><li><p>Heading</p></li><li><p>Tool one</p></li><li><p>Tool two</p></li></ol>');
  let from = 0;
  let to = 0;
  editor.state.doc.descendants((node, position) => {
    if (node.isText && node.text === "Tool one") from = position;
    if (node.isText && node.text === "Tool two") to = position + node.nodeSize;
  });
  editor.commands.setTextSelection({ from, to });
  expect(editor.commands.toggleOrderedList()).toBe(true);
  expect(editor.commands.toggleOrderedList()).toBe(true);
  expect(editor.commands.sinkListItem("listItem")).toBe(true);
  expect(editor.commands.setOrderedListStyle("decimal")).toBe(true);
  const html = editor.getHTML();
  editor.commands.setContent(html);
  expect(editor.getHTML()).toBe(html);
  expect(parseHtmlToParagraphs(html).map((block: { list: { style: string } }) => block.list.style)).toEqual(["alpha-upper", "decimal", "decimal"]);
});
