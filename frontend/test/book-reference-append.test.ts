import { describe, expect, it } from "vitest";

import type { BookSearchResult } from "@/modules/syllabus/data/search-books";
import {
  appendBooksToRows,
  appendBooksToTextField,
  booksNotYetCited,
} from "@/modules/syllabus/utils/book-reference-append";
import type { EditableLoopSection } from "@/modules/syllabus/types/editor";

function book(overrides: Partial<BookSearchResult> = {}): BookSearchResult {
  return {
    id: "book_1",
    title: "Microsoft Office 365 step by step",
    authors: ["Joan Lambert"],
    year: 2022,
    publisher: "Microsoft Press",
    isbn13: null,
    sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=987"],
    citation: "Joan Lambert. 2022. Microsoft Office 365 step by step. Microsoft Press.",
    ...overrides,
  };
}

describe("appendBooksToTextField", () => {
  it("appends plain citations to an empty plain field", () => {
    const result = appendBooksToTextField(undefined, [book()], false);
    expect(result.added).toBe(1);
    expect(result.value).toBe("Joan Lambert. 2022. Microsoft Office 365 step by step. Microsoft Press.");
  });

  it("keeps existing plain lines and adds the new one below", () => {
    const result = appendBooksToTextField("Existing. 2020. A book. Press.", [book()], false);
    expect(result.added).toBe(1);
    expect(result.value.split("\n")).toHaveLength(2);
    expect(result.value.startsWith("Existing. 2020. A book. Press.")).toBe(true);
  });

  it("inserts a list item into the last existing list in a rich-text field", () => {
    const existing = "<h4>Campus</h4><ul><li>Some. 2019. Other book. Press.</li></ul>";
    const result = appendBooksToTextField(existing, [book()], true);
    expect(result.added).toBe(1);
    expect(result.value).toBe(
      "<h4>Campus</h4><ul><li>Some. 2019. Other book. Press.</li><li>Joan Lambert. 2022. Microsoft Office 365 step by step. Microsoft Press.</li></ul>",
    );
  });

  it("creates a list when a rich-text field has no list yet", () => {
    const result = appendBooksToTextField("<p>Reading list</p>", [book()], true);
    expect(result.added).toBe(1);
    expect(result.value).toContain("<ul><li>");
  });

  it("escapes markup inside the citation so a title cannot break the list", () => {
    const result = appendBooksToTextField(undefined, [book({ citation: "A. 2020. <script>x</script>." })], true);
    expect(result.value).not.toContain("<script>");
    expect(result.value).toContain("&lt;script&gt;");
  });

  it("does not add a book that is already listed", () => {
    const existing = "<ul><li>Joan Lambert. 2022. Microsoft Office 365 step by step. Microsoft Press.</li></ul>";
    const result = appendBooksToTextField(existing, [book()], true);
    expect(result.added).toBe(0);
    expect(result.value).toBe(existing);
  });

  it("does not add the same book twice in one batch", () => {
    const result = appendBooksToTextField(undefined, [book(), book()], false);
    expect(result.added).toBe(1);
  });

  it("distinguishes two editions of the same title by year", () => {
    const existing = "Joan Lambert. 2019. Microsoft Office 365 step by step. Microsoft Press.";
    const secondEdition = book({ id: "book_2", year: 2022, citation: "Joan Lambert. 2022. Microsoft Office 365 step by step. Microsoft Press." });
    const result = appendBooksToTextField(existing, [secondEdition], false);
    expect(result.added).toBe(1);
  });

  it("treats a shared biblionumber as the same record even with different rendering", () => {
    const existing = '<ul><li><a href="https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=987">Office 365</a></li></ul>';
    expect(booksNotYetCited(existing, [book()])).toHaveLength(0);
  });
});

describe("appendBooksToRows", () => {
  const section: EditableLoopSection = {
    id: "references",
    label: "References",
    kind: "loop",
    fields: [
      { name: "title" },
      { name: "author" },
      { name: "year" },
      { name: "citation" },
      { name: "notes" },
    ],
  };

  it("maps a book onto the loop's columns by role", () => {
    const result = appendBooksToRows([], [book()], section);
    expect(result.added).toBe(1);
    expect(result.value).toEqual([
      {
        title: "Microsoft Office 365 step by step",
        author: "Joan Lambert",
        year: "2022",
        citation: "Joan Lambert. 2022. Microsoft Office 365 step by step. Microsoft Press.",
        notes: "",
      },
    ]);
  });

  it("keeps existing rows and appends after them", () => {
    const existing = [{ title: "Old", author: "A", year: "2000", citation: "A. 2000. Old.", notes: "" }];
    const result = appendBooksToRows(existing, [book()], section);
    expect(result.value).toHaveLength(2);
    expect(result.value[0].title).toBe("Old");
  });

  it("does not duplicate a row whose book is already present", () => {
    const existing = [{ title: "Microsoft Office 365 step by step", author: "Joan Lambert", year: "2022", citation: "x", notes: "" }];
    const result = appendBooksToRows(existing, [book()], section);
    expect(result.added).toBe(0);
    expect(result.value).toHaveLength(1);
  });
});
