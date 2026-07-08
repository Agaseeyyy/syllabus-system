"use client";

export function StepLabel({
  index,
  children,
}: {
  index: number;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center gap-2 text-sm font-medium">
      <span className="grid size-5 place-items-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">
        {index}
      </span>
      {children}
    </div>
  );
}
