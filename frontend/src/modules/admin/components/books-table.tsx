"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import type { AdminBook } from "@/modules/admin/data/get-books";
import { SELECTABLE_SOURCES, SOURCE_LABELS } from "./book-sync-model";
import { makeColumns, type SortField } from "./books-table-columns";

// Radix Select forbids an empty-string item value (it is reserved for clearing
// the selection), so both filter dropdowns share one "no filter" sentinel the
// backend never sees.
const ALL_OPTION = "__all__";

const EMBEDDING_FILTERS = [
  { value: "embedded", label: "Embedded" },
  { value: "missing", label: "Missing embedding" },
];

const BOOKS_BASE_PATH = "/admin/books";

export function BooksTable({
  books,
  total,
  page,
  pageSize,
  error,
  query,
  sourceFilter,
  embeddingFilter,
  sort,
}: {
  books: AdminBook[];
  total: number;
  page: number;
  pageSize: number;
  error?: string;
  query: string;
  sourceFilter: string | null;
  embeddingFilter: string | null;
  sort?: string;
}) {
  const router = useRouter();
  const [queryDraft, setQueryDraft] = useState(query);

  // Every filter and the page number live in the URL, so the server component
  // refetches one page on each navigation and the URL is shareable.
  function buildHref(overrides: Record<string, string | null | undefined>) {
    const params = new URLSearchParams();
    const merged: Record<string, string | null | undefined> = {
      q: query || undefined,
      source: sourceFilter || undefined,
      embedding: embeddingFilter || undefined,
      sort: sort || undefined,
      // Page resets whenever a filter changes.
      page: String(page),
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) params.set(key, value);
    }
    const qs = params.toString();
    return qs ? `${BOOKS_BASE_PATH}?${qs}` : BOOKS_BASE_PATH;
  }

  const pushHref = (overrides: Record<string, string | null | undefined>) =>
    router.push(buildHref(overrides));

  // Debounced search: push q once typing settles.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (queryDraft.trim() !== query) {
        pushHref({ q: queryDraft.trim() || undefined, page: undefined });
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryDraft]);

  function handleSort(field: SortField) {
    const current = sort?.startsWith(`${field}:`) ? sort?.split(":")[1] : undefined;
    // First click sorts ascending; clicking the same column flips.
    const next = current === "asc" ? "desc" : "asc";
    pushHref({ sort: `${field}:${next}`, page: undefined });
  }

  return (
    <DataTableCard
      headerContent={
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <CardTitle>Book Catalog</CardTitle>
            {total > 0 ? (
              <Badge variant="outline" size="pill" semibold>
                {total} books
              </Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={queryDraft}
              onChange={(e) => setQueryDraft(e.target.value)}
              placeholder="Search title, publisher, ISBN or author…"
              aria-label="Search books"
              className="max-w-xs"
            />
            <Select
              value={sourceFilter ?? ALL_OPTION}
              onValueChange={(value) =>
                pushHref({
                  source: value === ALL_OPTION ? undefined : value,
                  page: undefined,
                })
              }
            >
              <SelectTrigger aria-label="Filter by source" size="sm" className="w-44">
                <SelectValue placeholder="All Sources" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_OPTION}>All Sources</SelectItem>
                {SELECTABLE_SOURCES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {SOURCE_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={embeddingFilter ?? ALL_OPTION}
              onValueChange={(value) =>
                pushHref({
                  embedding: value === ALL_OPTION ? undefined : value,
                  page: undefined,
                })
              }
            >
              <SelectTrigger aria-label="Filter by embedding state" size="sm" className="w-44">
                <SelectValue placeholder="Any Embedding" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_OPTION}>Any Embedding</SelectItem>
                {EMBEDDING_FILTERS.map((filter) => (
                  <SelectItem key={filter.value} value={filter.value}>
                    {filter.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {sourceFilter || embeddingFilter ? (
              <button
                type="button"
                onClick={() => pushHref({ source: undefined, embedding: undefined, page: undefined })}
                className="inline-flex items-center rounded-md border border-border bg-transparent px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                Clear filters
              </button>
            ) : null}
          </div>
        </div>
      }
    >
      {error ? (
        <p className="p-4 text-sm text-muted-foreground">{error}</p>
      ) : (
        <DataTable
          columns={makeColumns({ sort, onSort: handleSort })}
          data={books}
          emptyLabel="No books found."
          manualPagination
          rowCount={total}
          pagination={{ pageIndex: page - 1, pageSize }}
          onPaginationChange={(updater) => {
            const next =
              typeof updater === "function"
                ? updater({ pageIndex: page - 1, pageSize })
                : updater;
            pushHref({
              page: next.pageIndex === 0 ? undefined : String(next.pageIndex + 1),
            });
          }}
          paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t} books`}
          onRowClick={async (row) => {
            const value = row.original.isbn13 ?? row.original.title;
            await navigator.clipboard.writeText(value);
            toast.success(`Copied ${row.original.isbn13 ? "ISBN" : "title"} for ${row.original.title}.`);
          }}
          renderRowContextMenu={(row) => {
            const book = row.original;
            return (
              <ContextMenuContent className="w-48">
                <ContextMenuItem
                  onClick={async () => {
                    await navigator.clipboard.writeText(book.title);
                    toast.success("Copied title to clipboard.");
                  }}
                >
                  <Copy className="size-3.5" />
                  <span>Copy Title</span>
                </ContextMenuItem>
                {book.isbn13 ? (
                  <>
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      onClick={async () => {
                        await navigator.clipboard.writeText(book.isbn13!);
                        toast.success("Copied ISBN to clipboard.");
                      }}
                    >
                      <Copy className="size-3.5" />
                      <span>Copy ISBN</span>
                    </ContextMenuItem>
                  </>
                ) : null}
              </ContextMenuContent>
            );
          }}
        />
      )}
    </DataTableCard>
  );
}
