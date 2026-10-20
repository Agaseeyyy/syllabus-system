import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { expect, it } from "vitest";
import { CustomBulletList, CustomOrderedList } from "@/shared/components/forms/tiptap-custom-lists";
import { ImportedListSpacing } from "@/shared/components/forms/tiptap-imported-formatting";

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
