"use client";

export function StepLabel({
  index,
  children,
}: {
  index: number;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-1.5 sm:mb-2 flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium text-foreground">
      <span className="grid size-4.5 sm:size-5 place-items-center rounded-full bg-secondary text-[10px] sm:text-xs font-bold text-secondary-foreground shrink-0">
        {index}
      </span>
      {children}
    </div>
  );
}
