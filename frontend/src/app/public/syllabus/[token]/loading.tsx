import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

export default function Loading() {
  return (
    <PhantomSkeleton>
      <div className="mx-auto flex min-h-svh w-full max-w-4xl flex-col gap-4 p-4 lg:p-8">
        <div className="flex items-center justify-between gap-4">
          <div className="h-8 w-64 rounded-md bg-muted" />
          <div className="h-9 w-28 rounded-md bg-muted" />
        </div>
        <div className="min-h-0 flex-1 rounded-lg border border-border/70 bg-card" />
      </div>
    </PhantomSkeleton>
  );
}
