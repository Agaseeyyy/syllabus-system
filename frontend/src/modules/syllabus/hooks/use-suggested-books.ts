"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { searchBooks } from "@/modules/syllabus/data/search-books";
import {
  appendBooksToRows,
  appendBooksToTextField,
  isLoopReferencesSection,
} from "@/modules/syllabus/utils/book-reference-append";
import { bookIdentity, resolveReferenceFieldKey } from "@/modules/syllabus/utils/book-references";
import type { BookSearchResult, BookSourceTag } from "@/modules/syllabus/data/search-books";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";

const TARGET_STORAGE_PREFIX = "sam-target-books:";

function targetStorageKey(syllabusId?: string): string {
  return `${TARGET_STORAGE_PREFIX}${syllabusId ?? "draft"}`;
}

/** Read the persisted target books for this syllabus, tolerating bad JSON. */
function readStoredTargets(syllabusId?: string): BookSearchResult[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(targetStorageKey(syllabusId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item === "object") : [];
  } catch {
    return [];
  }
}

/**
 * Suggested-books state for the AI copilot: catalog search results, the
 * books the instructor has checked, the books targeted for generation, and
 * adding either set to the draft's references field.
 */
export function useSuggestedBooks(
  form: UseFormReturn<SyllabusDraftFormValues>,
  sections?: EditableSyllabusSection[],
  syllabusId?: string,
) {
  const [suggestedBooks, setSuggestedBooks] = useState<BookSearchResult[]>([]);
  const [isSuggestingBooks, setIsSuggestingBooks] = useState(false);
  const [suggestBooksError, setSuggestBooksError] = useState<string | null>(null);
  const [bookQuery, setBookQuery] = useState("");
  const [checkedBookIds, setCheckedBookIds] = useState<string[]>([]);
  const [targetBooks, setTargetBooks] = useState<BookSearchResult[]>([]);

  // Target books survive a refresh within this browser session. They are a
  // generation input, not draft content, so they are not saved to the server:
  // a stale target list silently shaping the next run is worse than losing it.
  useEffect(() => {
    setTargetBooks(readStoredTargets(syllabusId));
  }, [syllabusId]);

  const persistTargets = useCallback(
    (next: BookSearchResult[]) => {
      setTargetBooks(next);
      if (typeof window === "undefined") return;
      try {
        window.sessionStorage.setItem(targetStorageKey(syllabusId), JSON.stringify(next));
      } catch {
        // Storage can be unavailable in private browsing; the in-memory list
        // still drives the current run.
      }
    },
    [syllabusId],
  );

  const [sourceFilter, setSourceFilter] = useState<BookSourceTag[]>([]);

  const suggestBooks = useCallback(async (query: string) => {
    if (!query.trim()) {
      setSuggestBooksError("Enter a search query");
      return;
    }
    setIsSuggestingBooks(true);
    setSuggestBooksError(null);
    const result = await searchBooks(query, undefined, sourceFilter.length ? sourceFilter : undefined);
    setIsSuggestingBooks(false);
    if (!result.ok) {
      setSuggestBooksError(result.error);
      return;
    }
    setSuggestedBooks(result.books);
    setCheckedBookIds([]);
    if (result.books.length === 0) {
      toast.message(sourceFilter.length ? "No books found in the selected catalogs." : "No books found for that query.");
    }
  }, [sourceFilter]);

  const toggleCheckedBook = useCallback((book: BookSearchResult) => {
    const identity = bookIdentity(book);
    setCheckedBookIds((prev) =>
      prev.includes(identity) ? prev.filter((id) => id !== identity) : [...prev, identity],
    );
  }, []);

  const toggleCheckAll = useCallback(() => {
    setCheckedBookIds((prev) =>
      prev.length === suggestedBooks.length ? [] : suggestedBooks.map((book) => bookIdentity(book)),
    );
  }, [suggestedBooks]);

  const checkedBooks = useMemo(
    () => suggestedBooks.filter((book) => checkedBookIds.includes(bookIdentity(book))),
    [suggestedBooks, checkedBookIds],
  );

  const isChecked = useCallback(
    (book: BookSearchResult) => checkedBookIds.includes(bookIdentity(book)),
    [checkedBookIds],
  );

  const isTargeted = useCallback(
    (book: BookSearchResult) =>
      targetBooks.some((target) => bookIdentity(target) === bookIdentity(book)),
    [targetBooks],
  );

  /**
   * Write books into the references field, choosing the append that fits the
   * field's actual shape (rich text, plain text, or structured rows).
   */
  const addBooksToReferences = useCallback(
    (books: BookSearchResult[], activeSectionId?: string) => {
      if (books.length === 0) return;
      const current: SyllabusDraftFormValues["contents"] =
        form.getValues("contents") || {};
      const targetKey = resolveReferenceFieldKey(current, sections, activeSectionId);
      const field = current[targetKey];
      const section = sections?.find((candidate) => candidate.id === targetKey);
      const targetLabel = section?.label || "references";

      if (Array.isArray(field)) {
        if (!isLoopReferencesSection(section)) {
          toast.error(
            "This syllabus stores references in a table this panel cannot edit. Add the book from the references section instead.",
          );
          return;
        }
        const { value, added } = appendBooksToRows(
          field as Record<string, string>[],
          books,
          section,
        );
        if (added === 0) {
          toast.message(`Those books are already listed in ${targetLabel}.`);
          return;
        }
        form.setValue("contents", { ...current, [targetKey]: value } as SyllabusDraftFormValues["contents"], {
          shouldDirty: true,
          shouldTouch: true,
          shouldValidate: true,
        });
        toast.success(added === 1 ? `Added 1 book to ${targetLabel}` : `Added ${added} books to ${targetLabel}`);
        return;
      }

      if (typeof field !== "string" && field !== undefined && field !== null) {
        toast.error(`The ${targetLabel} field is not a format this panel can append to.`);
        return;
      }

      const value = typeof field === "string" ? field : "";
      // Rich text when the template marks the field so, or when the value is
      // already markup; either way the entries must go in as list items.
      const isRichText = Boolean(section?.kind === "variable" && section.field?.richText) ||
        /<[a-z][\s\S]*>/i.test(value);
      const result = appendBooksToTextField(value, books, isRichText);
      if (result.added === 0) {
        toast.message(`Those books are already listed in ${targetLabel}.`);
        return;
      }
      form.setValue("contents", { ...current, [targetKey]: result.value } as SyllabusDraftFormValues["contents"], {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });
      toast.success(
        result.added === 1 ? `Added 1 book to ${targetLabel}` : `Added ${result.added} books to ${targetLabel}`,
      );
    },
    [form, sections],
  );

  /**
   * The single "Add source" action.
   *
   * A source is one concept for the user, so adding one does what they expect
   * regardless of how the pipeline splits the work internally: the book joins
   * the syllabus reference list immediately (visible, and kept even if no week
   * ends up citing it), and it is attached to the request so the citation
   * planner sees it in the retained pool and evaluates it first for each week.
   * Neither half is optional: adding only the target would let a refused book
   * vanish without a trace, which is the confusing state this replaces.
   */
  const addSources = useCallback(
    (books: BookSearchResult[], activeSectionId?: string) => {
      if (books.length === 0) return;
      const fresh = books.filter((book) => !targetBooks.some((target) => bookIdentity(target) === bookIdentity(book)));
      // The reference list is the visible outcome, so write it first; the
      // target list is what the next run reads.
      addBooksToReferences(books, activeSectionId);
      if (fresh.length) persistTargets([...targetBooks, ...fresh]);
    },
    [addBooksToReferences, targetBooks, persistTargets],
  );

  /** Add a single book straight to the references section. */
  const addBookToReferences = useCallback(
    (book: BookSearchResult, activeSectionId?: string) => addBooksToReferences([book], activeSectionId),
    [addBooksToReferences],
  );

  /** Attach books to the next generation run without touching the references. */
  const addBooksToTargets = useCallback(
    (books: BookSearchResult[]) => {
      if (books.length === 0) return;
      const next = [...targetBooks];
      let added = 0;
      for (const book of books) {
        const identity = bookIdentity(book);
        if (next.some((target) => bookIdentity(target) === identity)) continue;
        next.push(book);
        added += 1;
      }
      if (added === 0) return;
      persistTargets(next);
    },
    [targetBooks, persistTargets],
  );

  const removeTargetBook = useCallback(
    (book: BookSearchResult) => {
      const identity = bookIdentity(book);
      persistTargets(targetBooks.filter((target) => bookIdentity(target) !== identity));
    },
    [targetBooks, persistTargets],
  );

  const clearTargetBooks = useCallback(() => persistTargets([]), [persistTargets]);

  return {
    suggestedBooks,
    isSuggestingBooks,
    suggestBooksError,
    bookQuery,
    setBookQuery,
    sourceFilter,
    setSourceFilter,
    suggestBooks,
    addSources,
    addBookToReferences,
    addBooksToReferences,
    setSuggestedBooks,
    checkedBookIds,
    checkedBooks,
    toggleCheckedBook,
    toggleCheckAll,
    isChecked,
    targetBooks,
    addBooksToTargets,
    removeTargetBook,
    clearTargetBooks,
    isTargeted,
  };
}
