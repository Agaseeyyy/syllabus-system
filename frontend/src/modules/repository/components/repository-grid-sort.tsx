import { Button } from "@/shared/components/ui/button";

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
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onSortToggle}
          className="h-auto px-1 font-semibold text-foreground hover:text-primary hover:bg-transparent"
        >
          {sortBy === "newest" ? "Newest First" : "Oldest First"}
        </Button>
      </div>
    </div>
  );
}
