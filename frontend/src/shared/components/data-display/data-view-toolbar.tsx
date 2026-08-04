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
        "flex flex-wrap items-center gap-3",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
        {start}
      </div>
      {end ? (
        <div className="ml-auto flex flex-wrap items-center gap-2">{end}</div>
      ) : null}
    </div>
  );
}
