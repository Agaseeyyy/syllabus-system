"use client";

import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Spinner } from "@/shared/components/ui/spinner";
import { SidebarGroupLabel } from "@/shared/components/ui/sidebar";

import type { BookSearchResult } from "@/modules/syllabus/actions/search-books.action";

export type SuggestedBooksPanelProps = {
  books: BookSearchResult[];
  isLoading: boolean;
  error: string | null;
  query: string;
  onQueryChange: (q: string) => void;
  onSearch: () => void;
  onAdd: (book: BookSearchResult) => void;
};

/**
 * Formats a BookSearchResult into a compact reference string.
 */
function formatBookReference(book: BookSearchResult): string {
  const parts: string[] = [book.title];
  if (book.authors.length > 0) {
    parts.push(`— ${book.authors.join(", ")}`);
  }
  const meta: string[] = [];
  if (book.year !== null) meta.push(String(book.year));
  if (book.publisher !== null) meta.push(book.publisher);
  if (meta.length > 0) {
    parts.push(`(${meta.join(", ")})`);
  }
  if (book.isbn13 !== null) parts.push(`ISBN-13: ${book.isbn13}`);
  return parts.join(" ");
}

export function SuggestedBooksPanel({
  books,
  isLoading,
  error,
  query,
  onQueryChange,
  onSearch,
  onAdd,
}: SuggestedBooksPanelProps) {
  const hasResults = books.length > 0 && !isLoading;

  return (
    <div className="flex shrink-0 flex-col gap-3">
      <SidebarGroupLabel className="h-auto px-0 uppercase tracking-wide">
        Book References
      </SidebarGroupLabel>

      <p className="text-muted-foreground text-xs">
        Search the local school library catalog for textbooks or references
        matching your course topic.
      </p>

      <div className="flex gap-2">
        <Input
          placeholder="Search for books…"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isLoading) onSearch();
          }}
          disabled={isLoading}
          className="flex-1"
        />
        <Button
          type="button"
          size="sm"
          disabled={!query.trim() || isLoading}
          onClick={onSearch}
        >
          {isLoading ? <Spinner data-icon="inline-start" /> : null}
          Search
        </Button>
      </div>

      {isLoading ? (
        <p className="flex items-center gap-2 text-muted-foreground text-sm">
          <Spinner />
          Searching…
        </p>
      ) : null}

      {error ? (
        <p className="text-destructive text-xs">{error}</p>
      ) : null}

      {hasResults ? (
        <ScrollArea className="max-h-48">
          <div className="flex flex-col gap-2 pr-2">
            {books.map((book, idx) => (
              <Card
                key={idx}
                size="sm"
                className="border-sidebar-border bg-sidebar/50"
              >
                <CardHeader className="pb-1">
                  <CardTitle className="text-xs font-medium leading-tight">
                    {book.title}
                  </CardTitle>
                  <CardDescription className="text-[10px] leading-tight">
                    {book.authors.join(", ") ?? "—"}
                    {book.year !== null ? ` (${book.year})` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-1 pt-0 pb-2">
                  {book.publisher ? (
                    <p className="text-muted-foreground text-[10px]">
                      {book.publisher}
                    </p>
                  ) : null}
                  {book.isbn13 ? (
                    <p className="text-muted-foreground text-[10px] font-mono">
                      ISBN-13: {book.isbn13}
                    </p>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-1 h-auto px-2 py-1 text-[10px]"
                    onClick={() => onAdd(book)}
                  >
                    Add to references
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </ScrollArea>
      ) : !isLoading && query.trim() ? (
        <p className="text-muted-foreground text-xs">No results found.</p>
      ) : null}
    </div>
  );
}

export { formatBookReference };