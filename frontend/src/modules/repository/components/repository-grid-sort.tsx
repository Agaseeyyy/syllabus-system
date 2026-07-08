type RepositoryGridSortProps = {
  count: number;
  sortBy: "newest" | "oldest";
  onSortToggle: () => void;
};

export function RepositoryGridSort({
  count,
  sortBy,
  onSortToggle,
}: RepositoryGridSortProps) {
  return (
    <div className="flex items-center justify-between py-3">
      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
        {count} Archived Records Found
      </span>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span>Sort By:</span>
        <button
          onClick={onSortToggle}
          className="font-semibold text-foreground flex items-center gap-0.5 hover:text-primary transition-colors cursor-pointer"
        >
          {sortBy === "newest" ? "Newest First" : "Oldest First"}
        </button>
      </div>
    </div>
  );
}