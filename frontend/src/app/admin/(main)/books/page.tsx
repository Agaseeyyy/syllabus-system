import type { Metadata } from "next";

import { getBooks } from "@/modules/admin/data/get-books";
import { SELECTABLE_SOURCES } from "@/modules/admin/components/book-sync-model";
import { BooksTable } from "@/modules/admin/components/books-table";

export const metadata: Metadata = {
  title: "Books | Admin",
  description: "Browse the synced book catalog",
};

const PAGE_SIZE = 20;

// Sort fields the admin table supports. The default (no sort param) is the
// server's: newest addition first.
const SORT_FIELDS = ["title", "publishYear", "chunkCount", "addedAt"] as const;
const SORT_DIRECTIONS = ["asc", "desc"] as const;
const EMBEDDING_FILTERS = ["embedded", "missing"] as const;

type AdminBooksSearchParams = {
  q?: string;
  source?: string;
  embedding?: string;
  sort?: string;
  page?: string;
};

export default async function AdminBooksPage({
  searchParams,
}: {
  searchParams: Promise<AdminBooksSearchParams>;
}) {
  const sp = await searchParams;

  const [field, direction] = String(sp.sort ?? "").split(":");
  const sort =
    (SORT_FIELDS as readonly string[]).includes(field) &&
    (SORT_DIRECTIONS as readonly string[]).includes(direction)
      ? `${field}:${direction}`
      : undefined;
  const source =
    sp.source && (SELECTABLE_SOURCES as readonly string[]).includes(sp.source)
      ? sp.source
      : null;
  const embedding = (EMBEDDING_FILTERS as readonly string[]).includes(sp.embedding ?? "")
    ? (sp.embedding as (typeof EMBEDDING_FILTERS)[number])
    : null;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const booksResult = await getBooks({
    page,
    pageSize: PAGE_SIZE,
    query: sp.q ?? "",
    source,
    embedding,
    sort,
  });

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-page flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <BooksTable
          books={booksResult.ok ? booksResult.books : []}
          total={booksResult.ok ? booksResult.total : 0}
          page={booksResult.ok ? booksResult.page : 1}
          pageSize={booksResult.ok ? booksResult.pageSize : PAGE_SIZE}
          error={booksResult.ok ? undefined : booksResult.error}
          query={sp.q ?? ""}
          sourceFilter={source}
          embeddingFilter={embedding}
          sort={sort}
        />
      </div>
    </div>
  );
}
