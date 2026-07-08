export function RepositoryHeaderSkeleton() {
  return (
    <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-background shrink-0 animate-pulse">
      <div className="flex items-center gap-2 min-w-0">
        <div className="h-5 w-5 rounded bg-muted" />
        <div className="h-4 w-4 rounded bg-muted" />
        <div className="h-5 w-16 rounded bg-muted" />

        <div className="h-4 w-48 rounded bg-muted" />
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="h-5 w-24 rounded bg-muted" />
        <div className="h-8 w-24 rounded bg-muted" />
      </div>
    </div>
  );
}