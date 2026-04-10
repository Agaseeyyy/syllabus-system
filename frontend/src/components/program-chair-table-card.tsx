import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

type ProgramChairTableCardProps = {
  title?: React.ReactNode;
  headerContent?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
};

export function ProgramChairTableCard({
  title,
  headerContent,
  children,
  className,
  contentClassName,
}: ProgramChairTableCardProps) {
  return (
    <Card
      className={cn(
        "border border-border/70 bg-card/95 py-0 shadow-lg",
        className,
      )}
    >
      {title || headerContent ? (
        <CardHeader className="border-b border-border/70 py-6">
          {headerContent ?? (
            <CardTitle className="text-base font-semibold text-foreground">
              {title}
            </CardTitle>
          )}
        </CardHeader>
      ) : null}

      <CardContent className={cn("p-0", contentClassName)}>
        {children}
      </CardContent>
    </Card>
  );
}
