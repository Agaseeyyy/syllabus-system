type ProgramChairPageShellProps = {
  children: React.ReactNode;
};

export function ProgramChairPageShell({
  children,
}: ProgramChairPageShellProps) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex flex-1 flex-col gap-4 p-4 lg:p-6">
        {children}
      </div>
    </div>
  );
}
