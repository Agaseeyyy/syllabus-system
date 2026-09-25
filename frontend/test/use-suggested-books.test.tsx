import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { UseFormReturn } from "react-hook-form";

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
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";

const hobbit = {
  title: "The Hobbit",
  authors: ["John Smith"],
  year: 1937,
  publisher: "Allen & Unwin",
  isbn13: "9780547928227",
} as unknown as BookSearchResult;

function setup(contents: Record<string, unknown>, sections?: EditableSyllabusSection[]) {
  const setValue = vi.fn();
  const form = {
    getValues: (key: string) => (key === "contents" ? contents : undefined),
    setValue,
  } as unknown as UseFormReturn<SyllabusDraftFormValues>;
  const { result } = renderHook(() => useSuggestedBooks(form, sections));
  return { result, setValue };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useSuggestedBooks", () => {
  describe("suggestBooks", () => {
    it("flags an empty query without calling the search API", async () => {
      const { result } = setup({});
      await act(() => result.current.suggestBooks("   "));
      expect(result.current.suggestBooksError).toBe("Enter a search query");
      expect(mocks.searchBooks).not.toHaveBeenCalled();
    });

    it("stores search results on success", async () => {
      mocks.searchBooks.mockResolvedValue({ ok: true, books: [hobbit] });
      const { result } = setup({});
      await act(() => result.current.suggestBooks("hobbit"));
      expect(mocks.searchBooks).toHaveBeenCalledWith("hobbit");
      expect(result.current.suggestedBooks).toEqual([hobbit]);
      expect(result.current.suggestBooksError).toBeNull();
    });

    it("toasts when no books are found", async () => {
      mocks.searchBooks.mockResolvedValue({ ok: true, books: [] });
      const { result } = setup({});
      await act(() => result.current.suggestBooks("nothing"));
      expect(mocks.toast.message).toHaveBeenCalledWith(
        "No books found for that query.",
      );
      expect(result.current.suggestedBooks).toEqual([]);
    });

    it("surfaces the search error message on failure", async () => {
      mocks.searchBooks.mockResolvedValue({ ok: false, error: "boom" });
      const { result } = setup({});
      await act(() => result.current.suggestBooks("x"));
      expect(result.current.suggestBooksError).toBe("boom");
    });
  });

  describe("addBookToReferences", () => {
    it("appends a numbered reference after existing string refs", () => {
      const { result, setValue } = setup({ references: "[1] a" });
      act(() => result.current.addBookToReferences(hobbit));
      expect(setValue).toHaveBeenCalledWith(
        "contents",
        {
          references:
            "[1] a\n[2] Smith, J. 1937. The Hobbit. Allen & Unwin. ISBN: 9780547928227",
        },
        { shouldDirty: true, shouldTouch: true, shouldValidate: true },
      );
      expect(mocks.toast.success).toHaveBeenCalledWith(
        'Added "The Hobbit" to references',
      );
    });

    it("targets the semantic reference section when one exists", () => {
      const sections = [
        { id: "resources", label: "Resources" },
      ] as unknown as EditableSyllabusSection[];
      const { result, setValue } = setup({}, sections);
      act(() => result.current.addBookToReferences(hobbit));
      expect(setValue).toHaveBeenCalledWith(
        "contents",
        {
          resources:
            "Smith, J. 1937. The Hobbit. Allen & Unwin. ISBN: 9780547928227",
        },
        { shouldDirty: true, shouldTouch: true, shouldValidate: true },
      );
      expect(mocks.toast.success).toHaveBeenCalledWith(
        'Added "The Hobbit" to Resources',
      );
    });

    it("refuses to touch structured reference rows", () => {
      const { result, setValue } = setup({ references: [{ author: "x" }] });
      act(() => result.current.addBookToReferences(hobbit));
      expect(setValue).not.toHaveBeenCalled();
      expect(mocks.toast.error).toHaveBeenCalledWith(
        "This syllabus uses structured reference rows. Please copy the book details manually.",
      );
    });
  });
});
