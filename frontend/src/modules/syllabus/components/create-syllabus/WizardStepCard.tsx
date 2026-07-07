import type { ReactNode } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";

interface WizardStepCardProps {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

export function WizardStepCard({
  icon,
  title,
  description,
  children,
  className,
  contentClassName,
}: WizardStepCardProps) {
  return (
    <Card className={className ?? "border-border shadow-sm"}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-3 text-2xl font-bold">
          <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
            {icon}
          </div>
          {title}
        </CardTitle>
        <CardDescription className="mt-1 text-sm leading-relaxed">
          {description}
        </CardDescription>
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  );
}
