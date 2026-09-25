import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";

type DataTableCardProps = {
  title?: React.ReactNode;
  headerContent?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  size?: "default" | "sm";
};

export function DataTableCard({
  title,
  headerContent,
  children,
  className,
  contentClassName,
  size = "default",
}: DataTableCardProps) {
  return (
    <Card size={size} className={className}>
      {title || headerContent ? (
        <CardHeader>
          {headerContent ?? <CardTitle>{title}</CardTitle>}
        </CardHeader>
      ) : null}

      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  );
}
