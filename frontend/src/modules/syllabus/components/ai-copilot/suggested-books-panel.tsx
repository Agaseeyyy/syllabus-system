"use client";

import { useState } from "react";
import { BookMarked, ChevronDown, ChevronRight, Library, ListPlus, Target, X } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Input } from "@/shared/components/ui/input";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Spinner } from "@/shared/components/ui/spinner";
import { SidebarGroupLabel } from "@/shared/components/ui/sidebar";

import type { BookSearchResult } from "@/modules/syllabus/data/search-books";

const SOURCE_LABELS: Record<string, string> = {
  CSPC_LIBRARY: "CSPC Library",
  OPEN_ALEX: "OpenAlex",
  OAPEN: "OAPEN",
};

function sourceLabel(tag: string): string {
  return SOURCE_LABELS[tag] ?? tag.replace(/_/g, " ").toLowerCase();
}

/** One catalog result: checkbox, bibliographic facts, source badges, preview. */
function BookResultCard({
  book,
  checked,
  targeted,
  onToggle,
  onAdd,
  onTarget,
}: {
  book: BookSearchResult;
  checked: boolean;
  targeted: boolean;
  onToggle: () => void;
  onAdd: () => void;
  onTarget: () => void;
}) {
  const [showPreview, setShowPreview] = useState(false);
  const toc = book.tableOfContents ?? [];
  const hasPreview = Boolean(book.description) || toc.length > 0;

  return (
    <div
      className={`rounded-lg border p-2.5 transition-colors ${
        checked ? "border-primary/40 bg-primary/5" : "border-border bg-card"
      }`}
    >
      <div className="flex items-start gap-2">
        <Checkbox
          checked={checked}
          onCheckedChange={onToggle}
          aria-label={`Select ${book.title}`}
          className="mt-0.5"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium leading-snug text-foreground">{book.title}</p>
          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
            {(book.authors ?? []).join(", ") || "Unknown author"}
            {book.year !== null ? ` · ${book.year}` : ""}
          </p>
          {book.publisher ? (
            <p className="text-xs leading-snug text-muted-foreground">{book.publisher}</p>
          ) : null}

          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {(book.sourceTags ?? []).length > 0 ? (
              (book.sourceTags ?? []).map((tag) => (
                <Badge
                  key={tag}
                  variant="outline"
                  size="xs"
                  tint={tag === "CSPC_LIBRARY" ? "primary" : "chart-2"}
                >
                  {tag === "CSPC_LIBRARY" ? <Library data-icon="inline-start" /> : null}
                  {sourceLabel(tag)}
                </Badge>
              ))
            ) : (
              <Badge variant="muted" size="xs">
                Source unknown
              </Badge>
            )}
            {targeted ? (
              <Badge variant="outline" size="xs" tint="chart-3">
                <Target data-icon="inline-start" />
                Targeted
              </Badge>
            ) : null}
          </div>

          {hasPreview ? (
            <div className="mt-1.5">
              <Button
                type="button"
                variant="quiet"
                size="xs"
                className="cursor-pointer"
                onClick={() => setShowPreview((prev) => !prev)}
              >
                {showPreview ? <ChevronDown data-icon="inline-start" /> : <ChevronRight data-icon="inline-start" />}
                {showPreview ? "Hide" : "Show"} description and contents
              </Button>
              {showPreview ? (
                <div className="mt-1 space-y-1.5 rounded-md bg-muted/50 p-2">
                  {book.description ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {book.description}
                    </p>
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
                    Evidence SAM will check when citing this book.
                  </p>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-1.5 text-xs italic text-muted-foreground">
              No description or contents on file.
            </p>
          )}

          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="cursor-pointer"
              onClick={onAdd}
            >
              <ListPlus data-icon="inline-start" />
              Add to references
            </Button>
            <Button
              type="button"
              size="xs"
              variant={targeted ? "quiet" : "outline"}
              className="cursor-pointer"
              onClick={onTarget}
              disabled={targeted}
            >
              <Target data-icon="inline-start" />
              {targeted ? "Targeted" : "Use for generation"}
            </Button>
          </div>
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
  onAdd: (book: BookSearchResult) => void;
  /** Multi-select state; when omitted the panel falls back to per-card actions. */
  checkedBookIds?: string[];
  onToggleChecked?: (book: BookSearchResult) => void;
  onToggleCheckAll?: () => void;
  onAddChecked?: () => void;
  /** Books pinned as generation context. */
  targetBooks?: BookSearchResult[];
  onTargetBook?: (book: BookSearchResult) => void;
  onTargetChecked?: () => void;
  onRemoveTarget?: (book: BookSearchResult) => void;
  onClearTargets?: () => void;
  isTargeted?: (book: BookSearchResult) => boolean;
  isChecked?: (book: BookSearchResult) => boolean;
};

export function SuggestedBooksPanel({
  books,
  isLoading,
  error,
  query,
  onQueryChange,
  onSearch,
  onAdd,
  checkedBookIds = [],
  onToggleChecked,
  onToggleCheckAll,
  onAddChecked,
  targetBooks = [],
  onTargetBook,
  onTargetChecked,
  onRemoveTarget,
  onClearTargets,
  isTargeted,
  isChecked,
}: SuggestedBooksPanelProps) {
  const hasResults = books.length > 0 && !isLoading;
  const checkedCount = checkedBookIds.length;
  const allChecked = hasResults && checkedCount === books.length;

  return (
    <div className="flex shrink-0 flex-col gap-3">
      <div className="flex items-center justify-between">
        <SidebarGroupLabel className="h-auto">
          Book References
        </SidebarGroupLabel>
        {targetBooks.length > 0 ? (
          <Badge variant="outline" size="xs" tint="chart-3">
            <Target data-icon="inline-start" />
            {targetBooks.length} targeted
          </Badge>
        ) : null}
      </div>

      <p className="text-muted-foreground text-xs">
        Search the library catalog for textbooks and references that match course topics. Add them to
        the references section, or target them so SAM prioritizes them when it builds the learning plan.
      </p>

      <div className="flex gap-2">
        <Input
          placeholder="Search for books by title, author, or topic…"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isLoading) onSearch();
          }}
          disabled={isLoading}
          className="flex-1"
        />
        <Button type="button" size="sm" disabled={!query.trim() || isLoading} onClick={onSearch}>
          {isLoading ? <Spinner data-icon="inline-start" /> : null}
          Search
        </Button>
      </div>

      {isLoading ? (
        <p className="flex items-center gap-2 text-muted-foreground text-sm">
          <Spinner />
          Searching the catalog…
        </p>
      ) : null}

      {error ? <p className="text-destructive text-xs">{error}</p> : null}

      {targetBooks.length > 0 ? (
        <div className="rounded-lg border border-chart-3/30 bg-chart-3/5 p-2">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
              <Target className="size-3 text-chart-3" />
              Target books for generation
            </p>
            {onClearTargets ? (
              <Button
                type="button"
                variant="quiet"
                size="xs"
                className="cursor-pointer"
                onClick={onClearTargets}
              >
                Clear all
              </Button>
            ) : null}
          </div>
          <ul className="mt-1 space-y-1">
            {targetBooks.map((book) => (
              <li
                key={book.id ?? book.title}
                className="flex items-start justify-between gap-2 text-xs leading-snug"
              >
                <span className="min-w-0 flex-1 text-foreground">
                  {book.title}
                  {book.year !== null ? (
                    <span className="text-muted-foreground"> ({book.year})</span>
                  ) : null}
                </span>
                {onRemoveTarget ? (
                  <Button
                    type="button"
                    variant="quiet-destructive"
                    size="icon-xs"
                    aria-label={`Remove ${book.title} from generation targets`}
                    className="shrink-0 cursor-pointer"
                    onClick={() => onRemoveTarget(book)}
                  >
                    <X />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-xs italic text-muted-foreground">
            SAM searches these first for weekly citations. A book is still cited only where its
            contents actually support the week.
          </p>
        </div>
      ) : null}

      {hasResults ? (
        <>
          <div className="flex items-center justify-between">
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

          {checkedCount > 0 ? (
            <div className="flex flex-wrap gap-1.5 rounded-md bg-muted/60 p-1.5">
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="cursor-pointer"
                onClick={onAddChecked}
                disabled={!onAddChecked}
              >
                <ListPlus data-icon="inline-start" />
                Add {checkedCount} to references
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="cursor-pointer"
                onClick={onTargetChecked}
                disabled={!onTargetChecked}
              >
                <Target data-icon="inline-start" />
                Use {checkedCount} for generation
              </Button>
            </div>
          ) : null}

          <ScrollArea className="max-h-80">
            <div className="flex flex-col gap-2 pr-2">
              {books.map((book, idx) => (
                <BookResultCard
                  key={book.id ?? `${book.title}-${idx}`}
                  book={book}
                  checked={isChecked ? isChecked(book) : false}
                  targeted={isTargeted ? isTargeted(book) : false}
                  onToggle={() => onToggleChecked?.(book)}
                  onAdd={() => onAdd(book)}
                  onTarget={() => onTargetBook?.(book)}
                />
              ))}
            </div>
          </ScrollArea>
        </>
      ) : !isLoading && query.trim() ? (
        <p className="text-muted-foreground text-xs">
          No books found. Try a broader topic, or a title or author name.
        </p>
      ) : !isLoading ? (
        <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
          <BookMarked className="size-3" />
          Search CSPC Library, OpenAlex, and OAPEN together.
        </p>
      ) : null}
    </div>
  );
}
