export function SectionHeading({ title }: { title: string }) {
  return (
    <h4 className="px-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
      {title}
    </h4>
  );
}
