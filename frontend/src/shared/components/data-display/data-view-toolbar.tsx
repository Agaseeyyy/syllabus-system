import { cn } from "@/shared/utils/utils";

type DataViewToolbarProps = {
  start: React.ReactNode;
  end?: React.ReactNode;
  className?: string;
};

export function DataViewToolbar({
  start,
  end,
  className,
}: DataViewToolbarProps) {
  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full",
        className,
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0 w-full flex-wrap">
        {start}
      </div>
      {end ? (
        <div className="w-full sm:w-auto sm:ml-auto flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">{end}</div>
      ) : null}
    </div>
  );
}
