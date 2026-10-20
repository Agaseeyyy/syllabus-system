import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, beforeEach, expect, it } from "vitest";
import { IndentParagraph } from "@/shared/components/forms/tiptap-indent-extension";
import { CustomBulletList, CustomOrderedList } from "@/shared/components/forms/tiptap-custom-lists";

const content = '<p>Introduction</p><ol data-list-style="outline"><li><p>First parent</p></li><li><p>Second parent</p><ol data-list-style="outline"><li><p>First child</p></li><li><p>Second child</p></li><li><p>Third child</p></li></ol></li><li><p>Third parent</p></li></ol><p>Closing</p>';
let editor: Editor;

beforeEach(() => {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      StarterKit.configure({ paragraph: false, orderedList: false, bulletList: false }),
      IndentParagraph,
      CustomOrderedList,
      CustomBulletList,
    ],
    content,
  });
});

afterEach(() => editor.destroy());

function selectText(first: string, last = first) {
  let from = -1;
  let to = -1;
  editor.state.doc.descendants((node, position) => {
    if (!node.isText) return;
    if (node.text === first) from = position + 1;
    if (node.text === last) to = position + node.nodeSize - 1;
  });
  expect(from).toBeGreaterThan(0);
  expect(to).toBeGreaterThanOrEqual(from);
  editor.commands.setTextSelection({ from, to });
}

it.each(["ordered", "bullet"])("does not pad text when the first %s list item cannot be nested", (kind) => {
  if (kind === "bullet") editor.commands.setContent(content.replaceAll("<ol", "<ul").replaceAll("</ol>", "</ul>"));
  selectText("First child", "Third child");
  const before = editor.getJSON();

  expect(editor.can().indent()).toBe(false);
  expect(editor.commands.indent()).toBe(false);
  expect(editor.getJSON()).toEqual(before);
});

it("does not pad a list paragraph when the cursor is inside its first item", () => {
  selectText("First child");
  editor.commands.setTextSelection(editor.state.selection.from);
  const before = editor.getJSON();

  expect(editor.commands.indent()).toBe(false);
  expect(editor.getJSON()).toEqual(before);
});

it("nests a text-only selection of later siblings under the preceding item", () => {
  selectText("Second child", "Third child");

  expect(editor.can().indent()).toBe(true);
  expect(editor.commands.indent()).toBe(true);
  const nestedItems = editor.view.dom.querySelectorAll("ol ol ol > li");
  expect(Array.from(nestedItems, (item) => item.textContent)).toEqual(["Second child", "Third child"]);
  expect(editor.view.dom.querySelector("p[style*='padding-left']")).toBeNull();
});

it("moves a selected parent together with its nested children", () => {
  selectText("Second parent", "Third child");

  expect(editor.commands.indent()).toBe(true);
  const root = editor.view.dom.querySelector("ol")!;
  expect(root.children).toHaveLength(2);
  const movedParent = root.children[0].querySelector("ol")!.firstElementChild!;
  expect(movedParent.querySelector("p")?.textContent).toBe("Second parent");
  expect(movedParent.querySelector("ol")?.children).toHaveLength(3);
  expect(editor.view.dom.querySelector("p[style*='padding-left']")).toBeNull();
});

it("outdents a selected nested group as complete list items", () => {
  selectText("First child", "Third child");

  expect(editor.commands.outdent()).toBe(true);
  const root = editor.view.dom.querySelector("ol")!;
  expect(Array.from(root.children, (item) => item.textContent)).toEqual([
    "First parent", "Second parent", "First child", "Second child", "Third child", "Third parent",
  ]);
  expect(root.querySelector("ol")).toBeNull();
  expect(editor.view.dom.querySelector("p[style*='padding-left']")).toBeNull();
});

it("continues to indent and outdent ordinary paragraphs", () => {
  selectText("Introduction");
  editor.commands.setTextSelection(editor.state.selection.from);

  expect(editor.commands.indent()).toBe(true);
  expect(editor.view.dom.querySelector("p")?.style.paddingLeft).toBe("20px");
  expect(editor.commands.outdent()).toBe(true);
  expect(editor.view.dom.querySelector("p")?.style.paddingLeft).toBe("");
});

it.each(["indent", "outdent"] as const)("does not apply paragraph %s to list text in a mixed selection", (command) => {
  editor.commands.setContent(content.replace("<p>Introduction", '<p style="padding-left: 20px">Introduction')
    .replace("<p>First child", '<p style="padding-left: 20px">First child'));
  const beforeList = editor.view.dom.querySelector("ol")!.outerHTML;
  selectText("Introduction", "Third child");

  expect(editor.commands[command]()).toBe(true);
  expect(editor.view.dom.querySelector("p")?.style.paddingLeft).toBe(command === "indent" ? "40px" : "");
  expect(editor.view.dom.querySelector("ol")!.outerHTML).toBe(beforeList);
});
