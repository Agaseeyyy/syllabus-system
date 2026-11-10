import { describe, expect, it } from "vitest";

import { groupLogLines, logGroupOf, type LogLine } from "@/modules/admin/components/book-sync-model";

const line = (ts: string, text: string, level: LogLine["level"] = "info"): LogLine => ({ ts, level, text });

describe("logGroupOf", () => {
  it("classifies repetitive rechunk / ingest lines", () => {
    expect(logGroupOf(line("t", '[bookSync] Rechunked "Book A" → 3 chunks'))).toBe("rechunk");
    expect(logGroupOf(line("t", '[bookSync] Kept existing 2 chunk(s) for "Book A" (nothing to rechunk)'))).toBe("rechunk");
    expect(logGroupOf(line("t", '[bookSync] Ingested 4 chunks for "Book A"'))).toBe("ingest");
  });

  it("leaves meaningful lines ungrouped", () => {
    expect(logGroupOf(line("t", "[bookSync] Koha page 21: 100 items"))).toBe("other");
    expect(logGroupOf(line("t", "[bookSync] MARC enrichment timed out for biblio 123", "warn"))).toBe("other");
    expect(logGroupOf(line("t", "[email-outbox] row x processing failed", "error"))).toBe("other");
  });
});

describe("groupLogLines", () => {
  it("folds a consecutive run of rechunk lines into one collapsible group", () => {
    const rows = groupLogLines([
      line("10:00:00", "[bookSync] Koha page 21: 100 items"),
      line("10:00:01", '[bookSync] Rechunked "A" → 1 chunks'),
      line("10:00:01", '[bookSync] Rechunked "B" → 4 chunks'),
      line("10:00:01", '[bookSync] Rechunked "C" → 2 chunks'),
      line("10:00:02", "[bookSync] manual book sync completed"),
    ]);

    expect(rows).toHaveLength(3);
    expect(rows[0].kind).toBe("line");
    expect(rows[1].kind).toBe("group");
    if (rows[1].kind === "group") {
      expect(rows[1].group).toBe("rechunk");
      expect(rows[1].lines).toHaveLength(3);
      expect(rows[1].firstTs).toBe("10:00:01");
      expect(rows[1].lastTs).toBe("10:00:01");
    }
    expect(rows[2].kind).toBe("line");
  });

  it("does not merge across different groups or an intervening normal line", () => {
    const rows = groupLogLines([
      line("t1", '[bookSync] Rechunked "A" → 1 chunks'),
      line("t2", "[bookSync] Koha page 22: 100 items"),
      line("t3", '[bookSync] Rechunked "B" → 1 chunks'),
      line("t4", '[bookSync] Ingested 2 chunks for "C"'),
    ]);
    expect(rows.map((r) => r.kind)).toEqual(["group", "line", "group", "group"]);
    expect(rows[2]).toMatchObject({ kind: "group", group: "rechunk" });
    expect(rows[3]).toMatchObject({ kind: "group", group: "ingest" });
  });

  it("preserves errors as plain, always-visible lines", () => {
    const rows = groupLogLines([
      line("t1", '[bookSync] Rechunked "A" → 1 chunks'),
      line("t2", "[email-outbox] row x failed", "error"),
    ]);
    expect(rows[1]).toEqual({ kind: "line", line: { ts: "t2", level: "error", text: "[email-outbox] row x failed" } });
  });
});
