"use client";

import { useCallback, useState } from "react";
import { type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { searchBooks } from "@/modules/syllabus/data/search-books";
import {
  formatBookReference,
  resolveReferenceFieldKey,
  type CitationStyle,
} from "@/modules/syllabus/utils/book-references";
import type { BookSearchResult } from "@/modules/syllabus/data/search-books";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";

/**
 * Suggested-books state for the AI copilot: query, search results, and adding
 * a selected book to the draft's references field dynamically.
 */
export function useSuggestedBooks(
  form: UseFormReturn<SyllabusDraftFormValues>,
  sections?: EditableSyllabusSection[],
) {
  const [suggestedBooks, setSuggestedBooks] = useState<BookSearchResult[]>([]);
  const [isSuggestingBooks, setIsSuggestingBooks] = useState(false);
  const [suggestBooksError, setSuggestBooksError] = useState<string | null>(null);
  const [bookQuery, setBookQuery] = useState("");

  const suggestBooks = useCallback(async (query: string) => {
    if (!query.trim()) {
      setSuggestBooksError("Enter a search query");
      return;
    }
    setIsSuggestingBooks(true);
    setSuggestBooksError(null);
    const result = await searchBooks(query);
    setIsSuggestingBooks(false);
    if (!result.ok) {
      setSuggestBooksError(result.error);
      return;
    }
    setSuggestedBooks(result.books);
    if (result.books.length === 0) {
      toast.message("No books found for that query.");
    }
  }, []);

  const addBookToReferences = useCallback(
    (
      book: BookSearchResult,
      style: CitationStyle = "acm",
      activeSectionId?: string,
    ) => {
      const current = (form.getValues("contents") || {}) as Record<string, unknown>;
      const targetKey = resolveReferenceFieldKey(current, sections, activeSectionId);
      const refs = current[targetKey];

      if (Array.isArray(refs)) {
        toast.error(
          "This syllabus uses structured reference rows. Please copy the book details manually.",
        );
        return;
      }

      let index: number | undefined;
      if (typeof refs === "string" && (style === "acm" || style === "ieee")) {
        const matches = refs.match(/\[(\d+)\]/g);
        index = matches ? matches.length + 1 : 1;
      }

      const refStr = formatBookReference(book, style, index);
      const updatedRef =
        typeof refs === "string" && refs.trim()
          ? `${refs}\n${refStr}`
          : refStr;
      const updated = { ...current, [targetKey]: updatedRef };
      form.setValue("contents" as any, updated as any, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });

      const targetLabel =
        sections?.find((s) => s.id === targetKey)?.label || "references";
      toast.success(
        `Added "${book.title}" to ${targetLabel} (${style.toUpperCase()})`,
      );
    },
    [form, sections],
  );

  return {
    suggestedBooks,
    isSuggestingBooks,
    suggestBooksError,
    bookQuery,
    setBookQuery,
    suggestBooks,
    addBookToReferences,
    setSuggestedBooks,
  };
}
