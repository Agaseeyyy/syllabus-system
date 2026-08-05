import { Package } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

export function RepositoryGridEmpty() {
  return (
    <div className="py-20">
      <Empty className="border border-dashed border-border py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Package className="size-4" />
          </EmptyMedia>
          <EmptyTitle>No archived records found</EmptyTitle>
          <EmptyDescription>
            Try adjusting your filters or search term.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
  );
}
