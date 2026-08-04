import type { ComponentProps, KeyboardEvent, ReactNode } from "react";

import { cn } from "@/shared/utils/utils";

interface SelectableCardProps extends Omit<ComponentProps<"div">, "title"> {
  active?: boolean;
  interactive?: boolean;
  title: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  indicator?: ReactNode;
  action?: ReactNode;
  onSelect?: () => void;
}

export function SelectableCard({
  active = false,
  interactive = true,
  title,
  description,
  badge,
  indicator,
  action,
  onSelect,
  className,
  children,
  onKeyDown,
  ...props
}: SelectableCardProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.key === "Enter" || event.key === " ") && onSelect) {
      event.preventDefault();
      onSelect();
    }
    onKeyDown?.(event);
  }

  return (
    <div
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={onSelect}
      onKeyDown={handleKeyDown}
      className={cn(
        "rounded-xl border p-4 transition-colors",
        interactive && "cursor-pointer",
        active
          ? "border-primary bg-primary/5 shadow-sm"
          : "border-border bg-card",
        className,
      )}
      {...props}
    >
      <div className="flex items-start gap-3">
        {indicator ? <div className="mt-0.5 shrink-0">{indicator}</div> : null}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-semibold text-foreground">{title}</p>
            {badge}
          </div>
          {description ? (
            <p className="mt-1 text-xs leading-snug text-muted-foreground">
              {description}
            </p>
          ) : null}
          {children}
          {action ? <div className="mt-3">{action}</div> : null}
        </div>
      </div>
    </div>
  );
}
