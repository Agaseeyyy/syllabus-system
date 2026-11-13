"use client";

import { useState } from "react";
import { BookMarked, ChevronDown, ChevronRight, ExternalLink, Info, ListFilter, Search, X } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Input } from "@/shared/components/ui/input";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";

import type { BookSearchResult, BookSourceTag } from "@/modules/syllabus/data/search-books";

const SOURCE_LABELS: Record<BookSourceTag, string> = {
  CSPC_LIBRARY: "CSPC Library",
  OPEN_ALEX: "OpenAlex",
  OAPEN: "OAPEN",
};

const SOURCE_TAGS: BookSourceTag[] = ["CSPC_LIBRARY", "OPEN_ALEX", "OAPEN"];

function sourceLabel(tag: string): string {
  return SOURCE_LABELS[tag as BookSourceTag] ?? tag.replace(/_/g, " ").toLowerCase();
}

/**
 * Where the user can actually get the book. A catalog record may be a physical
 * copy, an open-access PDF, or a publisher page behind a paywall, and saying so
 * is more useful than one generic "view" label.
 */
function sourceLink(book: BookSearchResult): { href: string; label: string } | null {
  const href = book.sourceUrls?.[0];
  if (!href) return null;
  const tags = book.sourceTags ?? [];
  if (tags.includes("CSPC_LIBRARY")) return { href, label: "View in library catalog" };
  if (tags.includes("OAPEN")) return { href, label: "Read full text" };
  return { href, label: "View publication" };
}

/** Shelf location for a physical copy, when the catalog carries it. */
function shelfLine(book: BookSearchResult): string | null {
  const parts = [book.libraryLocation, book.callNumber].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** One catalog result: select, bibliographic facts, source link, excerpt. */
function BookResultCard({
  book,
  checked,
  added,
  onToggle,
}: {
  book: BookSearchResult;
  checked: boolean;
  added: boolean;
  onToggle: () => void;
}) {
  const [showExcerpt, setShowExcerpt] = useState(false);
  const toc = book.tableOfContents ?? [];
  const hasExcerpt = Boolean(book.description) || toc.length > 0;
  const link = sourceLink(book);
  const shelf = shelfLine(book);

  return (
    <div
      data-book-id={book.id ?? undefined}
      className={`rounded-lg border p-3 transition-colors ${
        added ? "border-primary/30 bg-primary/5" : checked ? "border-primary/40 bg-background" : "border-border bg-card"
      }`}
    >
      <div className="flex items-start gap-2.5">
        {added ? (
          <BookMarked className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        ) : (
          <Checkbox
            checked={checked}
            onCheckedChange={onToggle}
            aria-label={`Select ${book.title}`}
            className="mt-0.5"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              className="min-w-0 flex-1 cursor-pointer text-left"
              onClick={() => hasExcerpt && setShowExcerpt((prev) => !prev)}
              aria-expanded={showExcerpt}
            >
              <span className="text-xs font-medium leading-snug text-foreground">{book.title}</span>
            </button>
            {hasExcerpt ? (
              showExcerpt ? (
                <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              ) : (
                <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              )
            ) : null}
          </div>

          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
            {(book.authors ?? []).join(", ") || "Unknown author"}
            {book.year !== null ? ` · ${book.year}` : ""}
          </p>
          {book.publisher ? (
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{book.publisher}</p>
          ) : null}
          {shelf ? <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{shelf}</p> : null}

          {link ? (
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              title={link.label}
              className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
            >
              View
              <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : null}

          {showExcerpt ? (
            <div className="mt-2 space-y-1.5 rounded-md bg-muted/50 p-2">
              {book.description ? (
                <p className="text-xs leading-relaxed text-muted-foreground">{book.description}</p>
              ) : null}
              {toc.length > 0 ? (
                <ul className="space-y-0.5">
                  {toc.map((entry, index) => (
                    <li key={index} className="text-xs leading-snug text-muted-foreground">
                      {entry}
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="text-xs italic text-muted-foreground">
                Catalog excerpt. Open the source above for the full text.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export type SuggestedBooksPanelProps = {
  books: BookSearchResult[];
  isLoading: boolean;
  error: string | null;
  query: string;
  onQueryChange: (q: string) => void;
  onSearch: () => void;
  /** Catalog filter; empty means every source. */
  sourceFilter?: BookSourceTag[];
  onSourceFilterChange?: (tags: BookSourceTag[]) => void;
  /** Add the selected books to the syllabus as sources for this draft. */
  onAddSelected?: () => void;
  checkedBookIds?: string[];
  onToggleChecked?: (book: BookSearchResult) => void;
  onToggleCheckAll?: () => void;
  /** Books already added to this draft. */
  targetBooks?: BookSearchResult[];
  /** When true, SAM cites only the selected books. */
  exclusiveBooks?: boolean;
  onExclusiveBooksChange?: (value: boolean) => void;
  onRemoveTarget?: (book: BookSearchResult) => void;
  onClearTargets?: () => void;
  onReviewGeneration?: () => void;
  isChecked?: (book: BookSearchResult) => boolean;
};

export function SuggestedBooksPanel({
  books,
  isLoading,
  error,
  query,
  onQueryChange,
  onSearch,
  sourceFilter = [],
  onSourceFilterChange,
  onAddSelected,
  checkedBookIds = [],
  onToggleChecked,
  onToggleCheckAll,
  targetBooks = [],
  exclusiveBooks = false,
  onExclusiveBooksChange,
  onRemoveTarget,
  onClearTargets,
  onReviewGeneration,
  isChecked,
}: SuggestedBooksPanelProps) {
  const hasResults = books.length > 0 && !isLoading;
  const checkedCount = checkedBookIds.length;
  const allChecked = hasResults && checkedCount === books.length;
  const addedIds = new Set(targetBooks.map((book) => book.id).filter(Boolean));
  const isAdded = (book: BookSearchResult) => Boolean(book.id && addedIds.has(book.id));

  return (
    <div className="flex flex-col gap-3">
      {targetBooks.length > 0 ? (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
              <BookMarked className="size-3.5 text-primary" aria-hidden />
              Sources for this draft ({targetBooks.length})
            </p>
            <div className="flex items-center gap-1.5">
              {onReviewGeneration ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="cursor-pointer"
                  onClick={onReviewGeneration}
                >
                  Back to Assist
                </Button>
              ) : null}
              {onClearTargets ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="cursor-pointer"
                  onClick={onClearTargets}
                >
                  Clear
                </Button>
              ) : null}
            </div>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <Checkbox
              id="sam-exclusive-sources"
              checked={exclusiveBooks}
              onCheckedChange={(checked) => onExclusiveBooksChange?.(checked === true)}
              className="mt-0"
            />
            <label htmlFor="sam-exclusive-sources" className="cursor-pointer text-xs text-muted-foreground">
              Cite only my selected sources
            </label>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="What citing only selected sources means"
                  className="inline-flex cursor-help items-center text-muted-foreground/70 transition-colors hover:text-foreground"
                >
                  <Info className="size-3.5" aria-hidden />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-64">
                SAM will not cite other catalog books. A week with no supporting source stays uncited.
              </TooltipContent>
            </Tooltip>
          </div>
          <ul className="mt-1.5 space-y-1">
            {targetBooks.map((book) => (
              <li key={book.id ?? book.title} className="flex items-start justify-between gap-2">
                <span className="min-w-0 flex-1 text-xs leading-snug text-foreground">
                  {book.title}
                  {book.year !== null ? <span className="text-muted-foreground"> ({book.year})</span> : null}
                </span>
                {onRemoveTarget ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-xs"
                    aria-label={`Remove ${book.title}`}
                    title={`Remove ${book.title}`}
                    className="shrink-0 cursor-pointer"
                    onClick={() => onRemoveTarget(book)}
                  >
                    <X />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="sticky top-0 z-10 -mx-1 flex flex-col gap-2.5 bg-sidebar/95 px-1 pb-2 pt-0.5 backdrop-blur-xs">
        <div className="flex gap-2">
          <Input
            placeholder="Search by title, author, or topic…"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isLoading) onSearch();
            }}
            disabled={isLoading}
            className="flex-1"
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon-sm"
                variant={sourceFilter.length ? "outline" : "quiet"}
                aria-label="Filter by catalog"
                title={sourceFilter.length ? `Filtered: ${sourceFilter.map(sourceLabel).join(", ")}` : "Filter by catalog"}
                disabled={isLoading}
                className="cursor-pointer"
              >
                <ListFilter />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Catalog</DropdownMenuLabel>
              {SOURCE_TAGS.map((tag) => (
                <DropdownMenuCheckboxItem
                  key={tag}
                  checked={sourceFilter.includes(tag)}
                  onCheckedChange={(checked) => {
                    const next = checked ? [...sourceFilter, tag] : sourceFilter.filter((item) => item !== tag);
                    onSourceFilterChange?.(next);
                  }}
                >
                  {sourceLabel(tag)}
                </DropdownMenuCheckboxItem>
              ))}
              {sourceFilter.length ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onSourceFilterChange?.([])}>Clear filter</DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button type="button" size="icon-sm" disabled={!query.trim() || isLoading} onClick={onSearch} aria-label="Search">
            {isLoading ? <Spinner /> : <Search />}
          </Button>
        </div>

        {hasResults ? (
          <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="quiet"
                size="xs"
                className="cursor-pointer"
                onClick={onToggleCheckAll}
                disabled={!onToggleCheckAll}
              >
                {allChecked ? "Clear selection" : "Select all"}
              </Button>
              <span className="text-xs text-muted-foreground">
                {books.length} result{books.length === 1 ? "" : "s"}
                {checkedCount > 0 ? ` · ${checkedCount} selected` : ""}
              </span>
            </div>

            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-block">
                  <Button
                    type="button"
                    size="xs"
                    variant={checkedCount > 0 ? "default" : "outline"}
                    className="cursor-pointer"
                    onClick={onAddSelected}
                    disabled={checkedCount === 0 || !onAddSelected}
                  >
                    <BookMarked data-icon="inline-start" />
                    {checkedCount > 1 ? `Add sources (${checkedCount})` : "Add source"}
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {checkedCount === 0
                  ? "Select one or more books to add as sources"
                  : `Add ${checkedCount} selected book${checkedCount > 1 ? "s" : ""} to this syllabus`}
              </TooltipContent>
            </Tooltip>
          </div>
        ) : null}
      </div>

      {isLoading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner />
          Searching the catalog…
        </p>
      ) : null}

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      {hasResults ? (
        <div className="flex flex-col gap-2">
          {books.map((book, idx) => (
            <BookResultCard
              key={book.id ?? `${book.title}-${idx}`}
              book={book}
              checked={isChecked ? isChecked(book) : false}
              added={isAdded(book)}
              onToggle={() => onToggleChecked?.(book)}
            />
          ))}
        </div>
      ) : !isLoading && query.trim() ? (
        <p className="text-xs text-muted-foreground">
          No books found. Try a broader topic, or a title or author name.
        </p>
      ) : !isLoading ? (
        <p className="text-xs text-muted-foreground">
          Search CSPC Library, OpenAlex, and OAPEN together.
        </p>
      ) : null}
    </div>
  );
}
