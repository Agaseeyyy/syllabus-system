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
    <Card className={className}>
      <CardHeader className="shrink-0">
        <CardTitle className="flex items-center">
          <div className="grid size-7 sm:size-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary text-sm sm:text-base">
            {icon}
          </div>
          <span className="ms-2.5 truncate text-lg font-bold sm:text-xl sm:ms-3">
            {title}
          </span>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  );
}
