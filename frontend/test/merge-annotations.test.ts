import { describe, expect, it } from "vitest";

import { mergeAddedAnnotations } from "@/modules/syllabus/utils/merge-annotations";

describe("mergeAddedAnnotations", () => {
  it("applies added spans and keeps text typed during the model call", () => {
    const snapshot = {
      course_description: "<p>Gender and development</p>",
      learning_plan: [{ content: "<p>Week 1</p>" }],
    };
    const annotated = {
      course_description: '<p><span data-annotation="gad">Gender and development</span></p>',
      learning_plan: [{ content: '<p>Week 1 <span data-annotation="ai">AI tools</span></p>' }],
    };
    // The user edited the first field while the pass was running.
    const live = {
      course_description: "<p>Gender and development (edited)</p>",
      learning_plan: [{ content: "<p>Week 1</p>" }],
    };
    const merged = mergeAddedAnnotations(live, snapshot, annotated);
    expect(merged.course_description).toBe("<p>Gender and development (edited)</p>");
    expect(merged.course_description).not.toContain("data-annotation");
    expect((merged.learning_plan as { content: string }[])[0].content).toContain('data-annotation="ai"');
  });

  it("leaves unrelated keys untouched", () => {
    const merged = mergeAddedAnnotations({ a: "x", _meta: "m" }, { a: "x" }, { a: '<p><span data-annotation="sdg">x</span></p>' });
    expect(merged._meta).toBe("m");
    expect(merged.a).toContain("data-annotation");
  });
});
