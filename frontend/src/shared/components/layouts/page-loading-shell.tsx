import { AppPageShell } from "./app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

/**
 * Generic static shell for a route segment whose page reads per-user data at the
 * top level. Under Cache Components such a page must sit behind a Suspense
 * boundary so its shell prerenders — that shell is also what `partialPrefetching`
 * prefetches — and its `loading.tsx` renders this while the real content streams in.
 */
export function PageLoadingShell() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <div className="space-y-6">
          <div className="h-8 w-48 rounded-md bg-muted" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-36 rounded-lg bg-muted" />
            ))}
          </div>
        </div>
      </PhantomSkeleton>
    </AppPageShell>
  );
}
