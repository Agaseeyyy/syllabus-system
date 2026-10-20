import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { expect, it } from "vitest";
import { CustomBulletList, CustomOrderedList } from "@/shared/components/forms/tiptap-custom-lists";
import { ImportedListSpacing } from "@/shared/components/forms/tiptap-imported-formatting";
import { getImportedListDisplayOrigin } from "@/shared/utils/rich-text";

it("retains source outline punctuation when reopening nested lists", () => {
  const editor = new Editor({ extensions: [StarterKit.configure({ trailingNode: false }), ImportedListSpacing], content: '<ol><li><p>Parent</p><ol data-list-trailing-dot="false"><li><p>Child</p></li></ol></li></ol>' });
  try {
    const html = editor.getHTML();
    editor.commands.setContent(html);
    expect(editor.view.dom.querySelector("ol ol")?.getAttribute("data-list-trailing-dot")).toBe("false");
    expect(editor.getHTML()).toBe(html);
  } finally {
    editor.destroy();
  }
});

it("removes only the shared outer marker offset for field display", () => {
  const html = '<ol data-list-indent="49.65" data-list-hanging="18"><li>A</li></ol><ol data-list-indent="70.9" data-list-hanging="18"><li>Tool</li></ol><ol data-list-indent="49.65" data-list-hanging="18"><li>B</li></ol><ol data-list-indent="90" data-list-hanging="18"><li>Reference</li></ol>';
  expect(getImportedListDisplayOrigin(html)).toBeCloseTo(31.65);
  expect(70.9 - 18 - getImportedListDisplayOrigin(html)).toBeCloseTo(21.25);
  expect(90 - 18 - getImportedListDisplayOrigin(html)).toBeCloseTo(40.35);
  expect(html).toContain('data-list-indent="90"');
});

it("does not use nested or table-cell offsets as the field origin", () => {
  expect(getImportedListDisplayOrigin('<table><tr><td><ol data-list-indent="4" data-list-hanging="2"><li>Cell</li></ol></td></tr></table><ol data-list-indent="54" data-list-hanging="18"><li>Parent<ul data-list-indent="12" data-list-hanging="6"><li>Child</li></ul></li></ol>')).toBe(36);
});

it("leaves unannotated lists and lists already at the field edge unchanged", () => {
  expect(getImportedListDisplayOrigin('<ol><li>Ordinary</li></ol>')).toBe(0);
  expect(getImportedListDisplayOrigin('<ol data-list-indent="12" data-list-hanging="18"><li>Item</li></ol>')).toBe(0);
});

it("preserves independent imported list positions and numbering when reopening content", () => {
  const extensions = [StarterKit.configure({ orderedList: false, bulletList: false, trailingNode: false }), CustomOrderedList, CustomBulletList, ImportedListSpacing];
  const editor = new Editor({ extensions, content: '<ol start="2" data-list-style="alpha-upper" data-list-indent="49.65" data-list-hanging="18"><li><p>Resources</p></li></ol><ol data-list-style="decimal" data-list-indent="90" data-list-hanging="18"><li><p>Reference</p></li></ol>' });
  try {
    const html = editor.getHTML();
    editor.commands.setContent(html);
    expect(editor.getHTML()).toBe(html);
    const lists = editor.view.dom.querySelectorAll("ol");
    expect(lists).toHaveLength(2);
    expect(lists[0].getAttribute("start")).toBe("2");
    expect(lists[0].getAttribute("data-list-style")).toBe("alpha-upper");
    expect(lists[0].getAttribute("data-list-indent")).toBe("49.65");
    expect((lists[1] as HTMLElement).style.getPropertyValue("--list-indent")).toBe("90pt");
    expect((lists[1] as HTMLElement).style.getPropertyValue("--list-hanging")).toBe("18pt");
  } finally {
    editor.destroy();
  }
});

it("does not add spacing to existing unannotated lists", () => {
  const editor = new Editor({ extensions: [StarterKit, ImportedListSpacing], content: "<ul><li><p>Existing item</p></li></ul>" });
  try {
    expect(editor.getHTML()).toBe("<ul><li><p>Existing item</p></li></ul>");
  } finally {
    editor.destroy();
  }
});

it("preserves relative spacing on nested bullet lists", () => {
  const editor = new Editor({ extensions: [StarterKit.configure({ trailingNode: false }), ImportedListSpacing], content: '<ul data-list-indent="36" data-list-hanging="18"><li><p>Parent</p><ul data-list-indent="24" data-list-hanging="12"><li><p>Child</p></li></ul></li></ul>' });
  try {
    const before = editor.getJSON();
    editor.commands.setContent(editor.getHTML());
    expect(editor.getJSON()).toEqual(before);
    expect(editor.view.dom.querySelector("ul ul")?.getAttribute("data-list-indent")).toBe("24");
  } finally {
    editor.destroy();
  }
});
