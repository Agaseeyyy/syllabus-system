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
      expect(mocks.searchBooks).toHaveBeenCalledWith("hobbit", undefined, undefined);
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
    it("appends the citation after existing plain-text refs", () => {
      const { result, setValue } = setup({ references: "An existing line. 2020. A book. Press." });
      act(() => result.current.addBookToReferences(hobbit));
      expect(setValue).toHaveBeenCalledWith(
        "contents",
        {
          references:
            "An existing line. 2020. A book. Press.\nSmith, J. 1937. The Hobbit. Allen & Unwin. ISBN: 9780547928227",
        },
        { shouldDirty: true, shouldTouch: true, shouldValidate: true },
      );
      expect(mocks.toast.success).toHaveBeenCalledWith(
        'Added 1 book to references',
      );
    });

    it("prefers the catalog's canonical citation over the local fallback", () => {
      const cataloged = {
        ...hobbit,
        citation: "John Smith. 1937. The Hobbit. Allen & Unwin.",
      } as BookSearchResult;
      const { result, setValue } = setup({});
      act(() => result.current.addBookToReferences(cataloged));
      expect(setValue).toHaveBeenCalledWith(
        "contents",
        { references: "John Smith. 1937. The Hobbit. Allen & Unwin." },
        { shouldDirty: true, shouldTouch: true, shouldValidate: true },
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
        'Added 1 book to Resources',
      );
    });

    it("appends a row when the references section is a structured loop", () => {
      const sections = [
        {
          id: "references",
          label: "References",
          kind: "loop",
          fields: [{ name: "title" }, { name: "year" }, { name: "citation" }],
        },
      ] as unknown as EditableSyllabusSection[];
      const { result, setValue } = setup({ references: [] }, sections);
      act(() => result.current.addBookToReferences(hobbit));
      expect(setValue).toHaveBeenCalledWith(
        "contents",
        {
          references: [
            {
              title: "The Hobbit",
              year: "1937",
              citation: "Smith, J. 1937. The Hobbit. Allen & Unwin. ISBN: 9780547928227",
            },
          ],
        },
        { shouldDirty: true, shouldTouch: true, shouldValidate: true },
      );
    });

    it("refuses a structured field whose section is not a known loop", () => {
      const { result, setValue } = setup({ references: [{ author: "x" }] });
      act(() => result.current.addBookToReferences(hobbit));
      expect(setValue).not.toHaveBeenCalled();
      expect(mocks.toast.error).toHaveBeenCalledWith(
        "This syllabus stores references in a table this panel cannot edit. Add the book from the references section instead.",
      );
    });

    it("does not add a book that is already listed", () => {
      const { result, setValue } = setup({
        references: "Smith, J. 1937. The Hobbit. Allen & Unwin. ISBN: 9780547928227",
      });
      act(() => result.current.addBookToReferences(hobbit));
      expect(setValue).not.toHaveBeenCalled();
      expect(mocks.toast.message).toHaveBeenCalledWith(
        "Those books are already listed in references.",
      );
    });
  });

  describe("generation targets", () => {
    it("pins books as targets and removes them again", () => {
      const { result } = setup({});
      act(() => result.current.addBooksToTargets([hobbit]));
      expect(result.current.targetBooks).toEqual([hobbit]);
      expect(result.current.isTargeted(hobbit)).toBe(true);

      act(() => result.current.removeTargetBook(hobbit));
      expect(result.current.targetBooks).toEqual([]);
    });

    it("does not add the same target twice", () => {
      const { result } = setup({});
      act(() => result.current.addBooksToTargets([hobbit]));
      act(() => result.current.addBooksToTargets([hobbit]));
      expect(result.current.targetBooks).toHaveLength(1);
    });

    it("adds a source to the reference list and attaches it for generation", () => {
      const { result, setValue } = setup({});
      act(() => result.current.addSources([hobbit]));
      // One action, both outcomes: the book is visible in the references and
      // attached to the request the planner reads.
      expect(setValue).toHaveBeenCalled();
      expect(result.current.targetBooks).toEqual([hobbit]);
    });
  });
});
