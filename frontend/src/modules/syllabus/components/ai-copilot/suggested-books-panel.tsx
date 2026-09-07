"use client";

import { useState } from "react";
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
import { cn } from "@/shared/utils/utils";

import type { BookSearchResult } from "@/modules/syllabus/data/search-books";
import {
  formatBookReference,
  type CitationStyle,
  CITATION_STYLE_LABELS,
} from "@/modules/syllabus/utils/book-references";

export type SuggestedBooksPanelProps = {
  books: BookSearchResult[];
  isLoading: boolean;
  error: string | null;
  query: string;
  onQueryChange: (q: string) => void;
  onSearch: () => void;
  onAdd: (book: BookSearchResult, style?: CitationStyle) => void;
};

export function SuggestedBooksPanel({
  books,
  isLoading,
  error,
  query,
  onQueryChange,
  onSearch,
  onAdd,
}: SuggestedBooksPanelProps) {
  const [citationStyle, setCitationStyle] = useState<CitationStyle>("apa");
  const hasResults = books.length > 0 && !isLoading;

  return (
    <div className="flex shrink-0 flex-col gap-3">
      <div className="flex items-center justify-between">
        <SidebarGroupLabel className="h-auto px-0 uppercase tracking-wide">
          Book References
        </SidebarGroupLabel>
        <span className="text-[10px] uppercase tracking-wider font-semibold text-primary/80 bg-primary/10 px-1.5 py-0.5 rounded">
          {CITATION_STYLE_LABELS[citationStyle].short}
        </span>
      </div>

      <p className="text-muted-foreground text-xs">
        Search the library catalog for textbooks and references that match
        course topics.
      </p>

      {/* Citation Style Switcher */}
      <div className="flex flex-col gap-1.5 rounded-lg border border-sidebar-border bg-sidebar/60 p-2">
        <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
          <span>Citation Standard</span>
          <span className="text-[10px] text-muted-foreground/80 font-normal">
            {CITATION_STYLE_LABELS[citationStyle].label}
          </span>
        </div>
        <div
          role="radiogroup"
          aria-label="Citation style format"
          className="inline-flex rounded-md border border-input bg-background/80 p-0.5 text-xs select-none"
        >
          {(["apa", "acm", "ieee"] as const).map((styleKey) => (
            <button
              key={styleKey}
              type="button"
              role="radio"
              aria-checked={citationStyle === styleKey}
              onClick={() => setCitationStyle(styleKey)}
              className={cn(
                "flex-1 py-1 px-1.5 text-center rounded text-[11px] font-medium transition-all cursor-pointer",
                citationStyle === styleKey
                  ? "bg-primary text-primary-foreground shadow-2xs font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40",
              )}
              title={CITATION_STYLE_LABELS[styleKey].description}
            >
              {CITATION_STYLE_LABELS[styleKey].short}
            </button>
          ))}
        </div>
      </div>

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
                  <CardDescription className="text-xs leading-tight">
                    {book.authors.join(", ") || "N/A"}
                    {book.year !== null ? ` (${book.year})` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-1 pt-0 pb-2">
                  {book.publisher ? (
                    <p className="text-muted-foreground text-xs">
                      {book.publisher}
                    </p>
                  ) : null}
                  {book.isbn13 ? (
                    <p className="text-muted-foreground text-xs font-mono">
                      ISBN-13: {book.isbn13}
                    </p>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-1 h-auto px-2 py-1 text-xs cursor-pointer"
                    onClick={() => onAdd(book, citationStyle)}
                  >
                    Add to references ({CITATION_STYLE_LABELS[citationStyle].short})
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </ScrollArea>
      ) : !isLoading && query.trim() ? (
        <p className="text-muted-foreground text-xs">
          No books found. Check the search terms and try again.
        </p>
      ) : null}
    </div>
  );
}
