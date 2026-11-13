"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { searchBooks } from "@/modules/syllabus/data/search-books";
import { bookIdentity } from "@/modules/syllabus/utils/book-references";
import type { BookSearchResult, BookSourceTag } from "@/modules/syllabus/data/search-books";

const TARGET_STORAGE_PREFIX = "sam-target-books:";
const EXCLUSIVE_STORAGE_PREFIX = "sam-exclusive-books:";

function targetStorageKey(syllabusId?: string): string {
  return `${TARGET_STORAGE_PREFIX}${syllabusId ?? "draft"}`;
}

function exclusiveStorageKey(syllabusId?: string): string {
  return `${EXCLUSIVE_STORAGE_PREFIX}${syllabusId ?? "draft"}`;
}

/** Read the persisted sources for this syllabus, tolerating bad JSON. */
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
 * Sources state for the AI copilot.
 *
 * A "source" is a book the instructor adds so SAM uses it when it builds the
 * learning plan and references. It is a generation input, not a draft edit:
 * selecting a book never writes a citation into the syllabus by hand. The
 * pipeline decides which books to cite and where, adding them to the
 * bibliography and the weekly cells during generation. That keeps one mental
 * model (NotebookLM-style: add sources, then ask) and leaves Section VI edits
 * to an explicit instructor instruction instead of a side effect of picking a
 * book.
 */
export function useSuggestedBooks(syllabusId?: string) {
  const [suggestedBooks, setSuggestedBooks] = useState<BookSearchResult[]>([]);
  const [isSuggestingBooks, setIsSuggestingBooks] = useState(false);
  const [suggestBooksError, setSuggestBooksError] = useState<string | null>(null);
  const [bookQuery, setBookQuery] = useState("");
  const [checkedBookIds, setCheckedBookIds] = useState<string[]>([]);
  const [targetBooks, setTargetBooks] = useState<BookSearchResult[]>([]);
  const [sourceFilter, setSourceFilter] = useState<BookSourceTag[]>([]);
  const [exclusiveBooks, setExclusiveBooksState] = useState(false);

  // Sources survive a refresh within this browser session. They are a
  // generation input, not draft content, so they are not saved to the server:
  // a stale source list silently shaping the next run is worse than losing it.
  useEffect(() => {
    setTargetBooks(readStoredTargets(syllabusId));
  }, [syllabusId]);

  useEffect(() => {
    try {
      setExclusiveBooksState(window.sessionStorage.getItem(exclusiveStorageKey(syllabusId)) === "true");
    } catch {
      // Storage can be unavailable; the default (off) still applies.
    }
  }, [syllabusId]);

  const setExclusiveBooks = useCallback((value: boolean) => {
    setExclusiveBooksState(value);
    try {
      window.sessionStorage.setItem(exclusiveStorageKey(syllabusId), String(value));
    } catch {
      // Storage can be unavailable; the in-memory flag still drives this run.
    }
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
    (book: BookSearchResult) => targetBooks.some((target) => bookIdentity(target) === bookIdentity(book)),
    [targetBooks],
  );

  /** The single "Add source" action: attach books to the next generation run. */
  const addSources = useCallback(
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
      if (added === 0) {
        toast.message("Those books are already added as sources.");
        return;
      }
      persistTargets(next);
      toast.success(
        added === 1
          ? `"${books[0].title}" added as a source`
          : `${added} books added as sources`,
      );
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
    setSuggestedBooks,
    checkedBookIds,
    checkedBooks,
    toggleCheckedBook,
    toggleCheckAll,
    isChecked,
    targetBooks,
    exclusiveBooks,
    setExclusiveBooks,
    removeTargetBook,
    clearTargetBooks,
    isTargeted,
  };
}
