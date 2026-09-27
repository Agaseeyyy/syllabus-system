import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { BooksTable } from "@/modules/admin/components/books-table";
import type { AdminBook } from "@/modules/admin/data/get-books";

// Mirrors the page's PAGE_SIZE so the skeleton table has the same row count.
const PAGE_SIZE = 20;

// A fixed date keeps the skeleton's "Added" column render-stable; the real
// values stream in once the loader resolves.
const placeholderBooks: AdminBook[] = Array.from({ length: PAGE_SIZE }, (_, i) => ({
  id: `loading-${i}`,
  title: "The C Programming Language",
  authors: [{ id: `loading-author-${i}`, name: "Kernighan & Ritchie" }],
  sourceTags: ["OPEN_ALEX"],
  chunkCount: 128,
  createdAt: "2026-01-01T00:00:00.000Z",
  embeddedAt: null,
}));

export default function Loading() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-page flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <PhantomSkeleton>
          <BooksTable
            books={placeholderBooks}
            total={placeholderBooks.length}
            page={1}
            pageSize={PAGE_SIZE}
            query=""
            sourceFilter={null}
            embeddingFilter={null}
          />
        </PhantomSkeleton>
      </div>
    </div>
  );
}
