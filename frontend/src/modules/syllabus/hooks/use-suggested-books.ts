"use client";

import { useCallback, useState } from "react";
import { type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { searchBooks } from "@/modules/syllabus/data/search-books";
import { formatBookReference } from "@/modules/syllabus/utils/book-references";
import type { BookSearchResult } from "@/modules/syllabus/data/search-books";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";

/**
 * Suggested-books state for the AI copilot: query, search results, and adding
 * a selected book to the draft's references field.
 */
export function useSuggestedBooks(
  form: UseFormReturn<SyllabusDraftFormValues>,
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
    (book: BookSearchResult, style: import("@/modules/syllabus/utils/book-references").CitationStyle = "apa") => {
      const current = form.getValues("contents");
      const refs = current.references;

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
      const updatedRef = refs ? `${refs}\n${refStr}` : refStr;
      const updated = { ...current, references: updatedRef };
      form.setValue("contents", updated, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });
      toast.success(`Added "${book.title}" to references (${style.toUpperCase()})`);
    },
    [form],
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
