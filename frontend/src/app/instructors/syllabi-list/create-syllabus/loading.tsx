import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

export default function Loading() {
  return (
    <PhantomSkeleton>
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
        <div className="h-8 w-64 rounded-md bg-muted" />
        <div className="grid flex-1 gap-4 lg:grid-cols-[1fr_20rem]">
          <div className="min-h-80 min-w-0 rounded-lg border border-border/70 bg-card" />
          <div className="h-64 rounded-lg border border-border/70 bg-card lg:h-auto" />
        </div>
      </div>
    </PhantomSkeleton>
  );
}
