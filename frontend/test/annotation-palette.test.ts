import { describe, expect, it } from "vitest";

import {
  ANNOTATION_COLOR_NAMES,
  ANNOTATION_PALETTE,
  annotationColorClass,
  annotationDimensionColor,
  annotationSwatchClass,
  canonicalAnnotationColorName,
  firstUnusedAnnotationColor,
  withAnnotationPaletteClasses,
} from "@syllabus-system/shared";

describe("annotation palette", () => {
  it("has eight Word-valid colours and no grey", () => {
    expect(ANNOTATION_PALETTE).toHaveLength(8);
    expect(ANNOTATION_COLOR_NAMES).toContain("darkBlue");
    expect(ANNOTATION_COLOR_NAMES).toContain("lightGray");
    expect(ANNOTATION_COLOR_NAMES).not.toContain("grey");
  });

  it("canonicalises case and the retired grey alias to lightGray", () => {
    expect(canonicalAnnotationColorName("DarkBlue")).toBe("darkBlue");
    expect(canonicalAnnotationColorName("grey")).toBe("lightGray");
    expect(canonicalAnnotationColorName("purple")).toBeNull();
    expect(annotationDimensionColor({ color: "GREY" })).toBe("lightGray");
    expect(annotationDimensionColor({})).toBe("lightGray");
    expect(annotationColorClass("darkblue")).toBe("annotation-color-darkBlue");
    // Chips get their own class: the mark class is pastel and disappears at
    // 12-32px, so the UI never borrows it.
    expect(annotationSwatchClass("darkblue")).toBe("annotation-swatch-darkBlue");
    expect(annotationSwatchClass("grey")).toBe("annotation-swatch-lightGray");
    expect(annotationSwatchClass(undefined)).toBe("annotation-swatch-lightGray");
  });

  it("assigns the eighth dimension a free colour", () => {
    const used = ANNOTATION_COLOR_NAMES.slice(0, 7);
    expect(firstUnusedAnnotationColor(used)).toBe(ANNOTATION_COLOR_NAMES[7]);
    expect(firstUnusedAnnotationColor(ANNOTATION_COLOR_NAMES)).toBeNull();
  });

  it("adds the configured palette class to marks and replaces stale ones", () => {
    const dimensions = [
      { key: "sdg", label: "SDG", color: "magenta" },
      { key: "dei", label: "DEI", color: "lightGray" },
    ];
    const html = '<p><span data-annotation="sdg" class="annotation-color-cyan other">Energy</span>'
      + ' <span data-annotation="dei">Equity</span> <span data-annotation="unknown">Plain</span></p>';
    const out = withAnnotationPaletteClasses(html, dimensions);
    expect(out).toContain('class="other annotation-color-magenta"');
    expect(out).toContain('data-annotation="dei" class="annotation-color-lightGray"');
    expect(out).toContain('<span data-annotation="unknown">Plain</span>');
    expect(out).not.toContain("annotation-color-cyan");
  });

  it("falls back to built-in colours when no dimensions are supplied", () => {
    const out = withAnnotationPaletteClasses('<span data-annotation="gad">Gender</span>');
    expect(out).toContain('class="annotation-color-yellow"');
  });
});
