export function SidebarGroupPreview({
  title,
  rows,
}: {
  title: string;
  rows: number;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium text-foreground">{title}</p>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-8 w-full rounded-md border border-border/60" />
      ))}
    </div>
  );
}
