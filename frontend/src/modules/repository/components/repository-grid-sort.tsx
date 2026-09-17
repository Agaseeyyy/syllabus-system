import { ArrowUpDown } from "lucide-react";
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
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-3">
      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
        {count} {count === 1 ? "Archived Record" : "Archived Records"} Found
      </span>
      <div className="flex items-center gap-2 self-start sm:self-auto text-xs text-muted-foreground">
        <span className="shrink-0">Sort By:</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onSortToggle}
          className="h-7.5 px-2.5 gap-1.5 text-xs font-medium bg-background text-foreground hover:text-primary hover:bg-muted/50"
        >
          <ArrowUpDown className="size-3 text-muted-foreground" />
          <span>{sortBy === "newest" ? "Newest First" : "Oldest First"}</span>
        </Button>
      </div>
    </div>
  );
}
