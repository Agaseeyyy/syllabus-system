import type { ReactNode } from "react";

/**
 * The frame every settings surface shares, so the Admin, Dean Staff and Program
 * Chair pages start at the same x/y. Mirrors the Admin settings page exactly:
 * the shell header is the page's only title.
 */
export function SettingsPageShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-page flex-1 flex-col gap-6 p-4 lg:p-6 bg-muted/40">
        {children}
      </div>
    </div>
  );
}
