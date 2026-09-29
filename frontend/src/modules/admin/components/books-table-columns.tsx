"use client";

import type { ColumnDef } from "@tanstack/react-table";

import { Status, StatusIndicator, StatusLabel } from "@/shared/components/ui/status";
import { Badge } from "@/shared/components/ui/badge";
import { RelativeTime } from "@/shared/components/relative-time";
import type { AdminBook } from "@/modules/admin/data/get-books";
import { SOURCE_LABELS } from "./book-sync-model";
import { SortHeader } from "@/shared/components/data-display/sort-header";

// Sort columns the server accepts; the names must match the backend's
// BOOK_SORTS whitelist in admin.routes.js.
export type SortField = "title" | "publishYear" | "chunkCount" | "addedAt";

export function makeColumns({
  sort,
  onSort,
}: {
  sort?: string;
  onSort: (field: SortField) => void;
}): ColumnDef<AdminBook>[] {
  return [
    {
      accessorKey: "title",
      header: () => <SortHeader label="Title" field="title" sort={sort} onSort={onSort} />,
      cell: ({ row }) => {
        const book = row.original;
        const authors = book.authors.map((author) => author.name);
        return (
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-foreground">
              {book.title}
              {book.subtitle ? (
                <span className="ml-1.5 font-normal text-muted-foreground">{book.subtitle}</span>
              ) : null}
            </span>
            {authors.length > 0 ? (
              <span className="truncate text-xs text-muted-foreground">{authors.join(", ")}</span>
            ) : null}
          </div>
        );
      },
    },
    {
      accessorKey: "publisher",
      header: "Publisher",
      cell: ({ row }) =>
        row.original.publisher ? (
          <span className="block max-w-48 truncate text-sm text-muted-foreground">
            {row.original.publisher}
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        ),
    },
    {
      accessorKey: "publishYear",
      header: () => (
        <SortHeader label="Year" field="publishYear" sort={sort} onSort={onSort} />
      ),
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground tabular-nums">
          {row.original.publishYear ?? "—"}
        </span>
      ),
    },
    {
      id: "source",
      header: "Source",
      cell: ({ row }) => {
        const tags = row.original.sourceTags ?? [];
        if (tags.length === 0) {
          return <span className="text-sm text-muted-foreground">—</span>;
        }
        return (
          <div className="flex flex-wrap gap-1">
            {tags.map((tag) => (
              <Badge key={tag} variant="outline">
                {SOURCE_LABELS[tag] ?? tag}
              </Badge>
            ))}
          </div>
        );
      },
    },
    {
      accessorKey: "chunkCount",
      header: () => (
        <SortHeader label="Chunks" field="chunkCount" sort={sort} onSort={onSort} />
      ),
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground tabular-nums">
          {row.original.chunkCount}
        </span>
      ),
    },
    {
      id: "embedding",
      header: "Embedding",
      cell: ({ row }) => (
        <Status variant={row.original.embeddedAt ? "success" : "default"}>
          <StatusIndicator />
          <StatusLabel>{row.original.embeddedAt ? "Embedded" : "Missing"}</StatusLabel>
        </Status>
      ),
    },
    {
      accessorKey: "createdAt",
      header: () => (
        <div className="flex justify-end">
          <SortHeader label="Added" field="addedAt" sort={sort} onSort={onSort} />
        </div>
      ),
      cell: ({ row }) => (
        <span className="block whitespace-nowrap text-right text-sm text-muted-foreground">
          <RelativeTime date={row.original.createdAt} />
        </span>
      ),
    },
  ];
}
