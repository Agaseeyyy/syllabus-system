import { describe, expect, it } from "vitest";

import {
  findLoopRowIndexForWeek,
  normalizeWeekLabel,
} from "@/modules/syllabus/utils/loop-row-focus";

const fields = [
  { name: "time_frame_and_contact_hours", semantic: { role: "week_range" } },
  { name: "content_area" },
];

const rows = [
  { time_frame_and_contact_hours: "Week 1 (5 hrs: 2 Lec, 3 Lab)", content_area: "Orientation" },
  { time_frame_and_contact_hours: "<p>Weeks 2-3</p>", content_area: "Data" },
  { time_frame_and_contact_hours: "Weeks 4-5 (10 hrs: 4 Lec, 6 Lab)", content_area: "Networks" },
];

describe("normalizeWeekLabel", () => {
  it("keeps the week span and ignores case, HTML, whitespace, and trailing copy", () => {
    expect(normalizeWeekLabel("Week 1")).toBe("week 1");
    expect(normalizeWeekLabel("  WEEK   1 (5 hrs: 2 Lec, 3 Lab) ")).toBe("week 1");
    expect(normalizeWeekLabel("<p>Weeks 4–5 (10 hrs: 4 Lec, 6 Lab)</p>")).toBe("weeks 4-5");
    expect(normalizeWeekLabel("CARE WEEK")).toBeNull();
  });
});

describe("findLoopRowIndexForWeek", () => {
  it("matches the normalized week label before using the fallback row index", () => {
    expect(
      findLoopRowIndexForWeek({ rows, fields, week: "Week 1", fallbackIndex: 99 }),
    ).toBe(0);
    expect(
      findLoopRowIndexForWeek({ rows, fields, week: "Weeks 4-5", fallbackIndex: 0 }),
    ).toBe(2);
  });

  it("falls back to the clamped target row index for an unknown label", () => {
    expect(
      findLoopRowIndexForWeek({ rows, fields, week: "Week 17", fallbackIndex: 99 }),
    ).toBe(2);
    expect(
      findLoopRowIndexForWeek({ rows, fields, week: "Week 17", fallbackIndex: -4 }),
    ).toBe(0);
    expect(
      findLoopRowIndexForWeek({ rows: [], fields, week: "Week 17", fallbackIndex: 2 }),
    ).toBe(0);
  });

  it("reads week-named columns even without a semantic mapping", () => {
    expect(
      findLoopRowIndexForWeek({
        rows: [{ time_frame: "Week 3" }, { time_frame: "Week 4" }],
        fields: [{ name: "time_frame" }],
        week: "Week 4",
        fallbackIndex: 0,
      }),
    ).toBe(1);
  });
});
