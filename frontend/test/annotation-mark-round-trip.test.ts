import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";

import { AnnotationMark } from "@/shared/components/forms/tiptap-annotation-mark";

let editor: Editor | null = null;

function roundTrip(html: string): { before: string; after: string } {
  editor = new Editor({
    extensions: [StarterKit, AnnotationMark],
    content: html,
  });
  const after = editor.getHTML();
  return { before: html, after };
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe("annotation mark round trip", () => {
  it("keeps a built-in key through a load/save cycle", () => {
    const { after } = roundTrip('<p><span data-annotation="sdg">Renewable energy</span> target</p>');
    expect(after).toContain('data-annotation="sdg"');
    expect(after).toContain("Renewable energy");
  });

  it("keeps a custom configured key instead of deleting the span on re-save", () => {
    // A PC-configured dimension ("dei") is not one of the three built-ins, but
    // its span must survive: dropping it here would erase the AI pass's marks
    // the first time an instructor edits the field.
    const { after } = roundTrip('<p><span data-annotation="dei">Equity audit</span> is required</p>');
    expect(after).toContain('data-annotation="dei"');
    expect(after).toContain("Equity audit");
    expect(after).toContain("Dei highlight");
  });

  it("normalises a padded, uppercase built-in value and keeps it", () => {
    const { after } = roundTrip('<p><span data-annotation="  SDG  ">Energy</span></p>');
    expect(after).toContain('data-annotation="sdg"');
    expect(after).toContain("Sustainable Development Goal highlight");
  });

  it("carries the configured palette class for a custom dimension", () => {
    editor = new Editor({
      extensions: [
        StarterKit,
        AnnotationMark.configure({
          annotationDimensions: [
            { key: "sdg", label: "SDG", name: "Sustainable Development Goal", color: "magenta" },
            { key: "dei", label: "DEI", name: "Diversity and Inclusion", color: "darkBlue" },
          ],
        }),
      ],
      content: '<p><span data-annotation="dei">Equity audit</span> and <span data-annotation="sdg">Energy</span></p>',
    });
    const after = editor.getHTML();
    expect(after).toContain('data-annotation="dei"');
    expect(after).toContain("annotation-color-darkBlue");
    expect(after).toContain("annotation-color-magenta");
    expect(after).not.toContain("annotation-color-cyan");
    // The configured long name, not the humanised key, titles the custom mark.
    expect(after).toContain("Diversity and Inclusion highlight");
  });

  it("drops a value that is not a key at all", () => {
    const { after } = roundTrip('<p><span data-annotation="not a key!">Plain</span></p>');
    expect(after).not.toContain("data-annotation");
    expect(after).toContain("Plain");
  });
});
