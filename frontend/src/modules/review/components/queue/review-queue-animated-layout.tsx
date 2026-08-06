"use client";

interface ReviewQueueAnimatedLayoutProps {
  stats: React.ReactNode;
  table: React.ReactNode;
}

export function ReviewQueueAnimatedLayout({
  stats,
  table,
}: ReviewQueueAnimatedLayoutProps) {
  return (
    <div className="flex flex-col gap-4">
      <div>{stats}</div>
      <div>{table}</div>
    </div>
  );
}
