import { describe, expect, it } from "vitest";

import type { RpaSyncPreview } from "@/modules/courses/types/rpa-sync";
import {
  buildSyncPreviewSummary,
  formatCourseUnits,
  isExpiredPreviewError,
} from "@/modules/courses/utils/sync-preview";

function makePreview(overrides: Partial<RpaSyncPreview> = {}): RpaSyncPreview {
  return {
    mode: "preview",
    token: "tok_123",
    expiresAt: "2026-12-05T03:00:00Z",
    term: {
      periodCode: "20261",
      academicYear: "2026-2027",
      semester: "1st Semester",
    },
    department: "CCS",
    level: "TERTIARY",
    fullSnapshot: true,
    stats: {},
    coursesToCreate: [],
    coursesToUpdate: [],
    coursesSkippedManual: [],
    ambiguousCourses: [],
    protectedSyllabi: [],
    failedInstructors: [],
    ...overrides,
  };
}

describe("buildSyncPreviewSummary", () => {
  it("marks an empty preview with zero changes and zero warnings", () => {
    const summary = buildSyncPreviewSummary(makePreview());

    expect(summary.isEmpty).toBe(true);
    expect(summary.warnings).toEqual([]);
    expect(summary.counts).toEqual({
      created: 0,
      updated: 0,
      skipped: 0,
      warnings: 0,
    });
  });

  it("collects warnings and counts from preview lists and stats", () => {
    const summary = buildSyncPreviewSummary(
      makePreview({
        stats: { protectedSyllabi: 4 },
        coursesToCreate: [
          { courseCode: "CS101", title: "Intro to CS", units: 3 },
        ],
        coursesToUpdate: [
          {
            id: "c1",
            courseCode: "CS102",
            title: "Data Structures",
            units: 3,
            previousTitle: "Data Struct",
            previousUnits: 3,
          },
        ],
        coursesSkippedManual: [
          { id: "c2", courseCode: "CS103", title: "Algorithms" },
        ],
        ambiguousCourses: [
          { code: "CS104", title: null, candidates: ["a", "b"] },
        ],
        protectedSyllabi: [
          {
            courseId: "c1",
            courseCode: "CS102",
            syllabi: [
              {
                id: "s1",
                status: "APPROVED",
                academicYear: "2026-2027",
                semester: "1st Semester",
              },
            ],
          },
        ],
        failedInstructors: [{ code: "INST1", reason: "Timeout" }],
      }),
      [
        {
          code: "CS105",
          title: "OS",
          existingId: "c5",
          existingTitle: "Operating Systems",
        },
      ],
    );

    expect(summary.isEmpty).toBe(false);
    expect(summary.protectedSyllabusCount).toBe(1);
    expect(summary.counts).toEqual({
      created: 1,
      updated: 1,
      skipped: 1,
      warnings: 4,
    });
    expect(summary.warnings.map((w) => w.id)).toEqual([
      "ambiguous",
      "protected",
      "failed-instructors",
      "duplicates",
    ]);
  });

  it("counts each protected syllabus entry", () => {
    const summary = buildSyncPreviewSummary(
      makePreview({
        protectedSyllabi: [
          {
            courseId: "c1",
            courseCode: "CS102",
            syllabi: [
              {
                id: "s1",
                status: "PENDING",
                academicYear: "2026-2027",
                semester: "1st Semester",
              },
              {
                id: "s2",
                status: "APPROVED",
                academicYear: "2026-2027",
                semester: "1st Semester",
              },
            ],
          },
        ],
      }),
    );

    expect(summary.protectedSyllabusCount).toBe(2);
    expect(summary.warnings[0]?.message).toContain(
      "2 submitted or approved syllabi",
    );
  });
});

describe("formatCourseUnits", () => {
  it("formats singular, plural, and null units", () => {
    expect(formatCourseUnits(1)).toBe("1 unit");
    expect(formatCourseUnits(3)).toBe("3 units");
    expect(formatCourseUnits(null)).toBe("units unspecified");
  });
});

describe("isExpiredPreviewError", () => {
  it("detects expired preview messages case-insensitively", () => {
    expect(isExpiredPreviewError("Preview token has expired.")).toBe(true);
    expect(isExpiredPreviewError("EXPIRED preview")).toBe(true);
    expect(isExpiredPreviewError("Network error")).toBe(false);
  });
});
