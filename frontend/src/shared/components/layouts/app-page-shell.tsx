type AppPageShellProps = {
  children: React.ReactNode;
};

export function AppPageShell({ children }: AppPageShellProps) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-[calc(100vh-var(--header-height,0px))] flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        {children}
      </div>
    </div>
  );
}
