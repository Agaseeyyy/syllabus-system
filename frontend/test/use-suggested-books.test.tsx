import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  searchBooks: vi.fn(),
  toast: {
    info: vi.fn(),
    message: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/modules/syllabus/data/search-books", () => ({
  searchBooks: mocks.searchBooks,
}));

vi.mock("sonner", () => ({ toast: mocks.toast }));

import { useSuggestedBooks } from "@/modules/syllabus/hooks/use-suggested-books";
import type { BookSearchResult } from "@/modules/syllabus/data/search-books";

const hobbit = {
  id: "book_1",
  title: "The Hobbit",
  authors: ["John Smith"],
  year: 1937,
  publisher: "Allen & Unwin",
  isbn13: "9780547928227",
} as unknown as BookSearchResult;

const second = {
  ...hobbit,
  id: "book_2",
  title: "The Lord of the Rings",
} as BookSearchResult;

function setup() {
  // A source is a generation input, so the hook takes only a syllabus id and
  // never receives (or writes to) the draft form.
  return renderHook(() => useSuggestedBooks("draft-1"));
}

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
});

describe("useSuggestedBooks", () => {
  describe("suggestBooks", () => {
    it("flags an empty query without calling the search API", async () => {
      const { result } = setup();
      await act(() => result.current.suggestBooks("   "));
      expect(result.current.suggestBooksError).toBe("Enter a search query");
      expect(mocks.searchBooks).not.toHaveBeenCalled();
    });

    it("stores search results on success", async () => {
      mocks.searchBooks.mockResolvedValue({ ok: true, books: [hobbit] });
      const { result } = setup();
      await act(() => result.current.suggestBooks("hobbit"));
      expect(mocks.searchBooks).toHaveBeenCalledWith("hobbit", undefined, undefined);
      expect(result.current.suggestedBooks).toEqual([hobbit]);
      expect(result.current.suggestBooksError).toBeNull();
    });

    it("passes the catalog filter to the search", async () => {
      mocks.searchBooks.mockResolvedValue({ ok: true, books: [hobbit] });
      const { result } = setup();
      act(() => result.current.setSourceFilter(["CSPC_LIBRARY"]));
      await act(() => result.current.suggestBooks("hobbit"));
      expect(mocks.searchBooks).toHaveBeenCalledWith("hobbit", undefined, ["CSPC_LIBRARY"]);
    });

    it("toasts when no books are found", async () => {
      mocks.searchBooks.mockResolvedValue({ ok: true, books: [] });
      const { result } = setup();
      await act(() => result.current.suggestBooks("nothing"));
      expect(mocks.toast.message).toHaveBeenCalledWith("No books found for that query.");
      expect(result.current.suggestedBooks).toEqual([]);
    });

    it("surfaces the search error message on failure", async () => {
      mocks.searchBooks.mockResolvedValue({ ok: false, error: "boom" });
      const { result } = setup();
      await act(() => result.current.suggestBooks("x"));
      expect(result.current.suggestBooksError).toBe("boom");
    });
  });

  describe("addSources", () => {
    it("attaches the books as sources WITHOUT touching the draft", () => {
      // The whole contract: a source is a generation input, not a manual
      // citation. The hook has no form reference at all, so it cannot write
      // anything into Section VI; the pipeline does that during generation.
      const { result } = setup();
      act(() => result.current.addSources([hobbit, second]));
      expect(result.current.targetBooks).toEqual([hobbit, second]);
    });

    it("confirms the addition to the instructor", () => {
      const { result } = setup();
      act(() => result.current.addSources([hobbit]));
      expect(mocks.toast.success).toHaveBeenCalledWith('"The Hobbit" added as a source');
    });

    it("does not add the same source twice", () => {
      const { result } = setup();
      act(() => result.current.addSources([hobbit]));
      act(() => result.current.addSources([hobbit]));
      expect(result.current.targetBooks).toHaveLength(1);
      expect(mocks.toast.message).toHaveBeenCalledWith("Those books are already added as sources.");
    });

    it("persists the sources in sessionStorage", () => {
      const { result } = setup();
      act(() => result.current.addSources([hobbit]));
      const stored = JSON.parse(window.sessionStorage.getItem("sam-target-books:draft-1") ?? "null");
      expect(stored).toEqual([hobbit]);
    });
  });

  describe("source lifecycle", () => {
    it("removes a single source and clears all of them", () => {
      const { result } = setup();
      act(() => result.current.addSources([hobbit, second]));
      act(() => result.current.removeTargetBook(hobbit));
      expect(result.current.targetBooks).toEqual([second]);
      act(() => result.current.clearTargetBooks());
      expect(result.current.targetBooks).toEqual([]);
    });

    it("reports whether a book is already a source", () => {
      const { result } = setup();
      expect(result.current.isTargeted(hobbit)).toBe(false);
      act(() => result.current.addSources([hobbit]));
      expect(result.current.isTargeted(hobbit)).toBe(true);
    });
  });

  describe("selection", () => {
    it("tracks checked books and supports select all / clear", async () => {
      mocks.searchBooks.mockResolvedValue({ ok: true, books: [hobbit, second] });
      const { result } = setup();
      await act(() => result.current.suggestBooks("tolkien"));

      act(() => result.current.toggleCheckedBook(hobbit));
      expect(result.current.checkedBooks).toEqual([hobbit]);
      expect(result.current.isChecked(hobbit)).toBe(true);

      act(() => result.current.toggleCheckAll());
      expect(result.current.checkedBooks).toHaveLength(2);

      act(() => result.current.toggleCheckAll());
      expect(result.current.checkedBooks).toHaveLength(0);
    });
  });

  describe("exclusive mode", () => {
    it("is off by default and persists when toggled", () => {
      const { result } = setup();
      expect(result.current.exclusiveBooks).toBe(false);
      act(() => result.current.setExclusiveBooks(true));
      expect(result.current.exclusiveBooks).toBe(true);
      expect(window.sessionStorage.getItem("sam-exclusive-books:draft-1")).toBe("true");
      act(() => result.current.setExclusiveBooks(false));
      expect(window.sessionStorage.getItem("sam-exclusive-books:draft-1")).toBe("false");
    });
  });
});
