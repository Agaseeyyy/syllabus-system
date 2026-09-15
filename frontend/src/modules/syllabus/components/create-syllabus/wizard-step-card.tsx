import type { ReactNode } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { cn } from "@/shared/utils/utils";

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
    <Card className={cn("border-border shadow-sm", className)}>
      <CardHeader className="p-3.5 sm:p-5 pb-2 sm:pb-3 shrink-0">
        <CardTitle className="flex items-center gap-2.5 sm:gap-3 text-lg sm:text-xl font-bold">
          <div className="grid size-7 sm:size-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary text-sm sm:text-base">
            {icon}
          </div>
          <span className="truncate">{title}</span>
        </CardTitle>
        <CardDescription className="mt-0.5 sm:mt-1 text-xs sm:text-sm leading-relaxed">
          {description}
        </CardDescription>
      </CardHeader>
      <CardContent className={cn("p-3.5 sm:p-5 pt-0 sm:pt-0", contentClassName)}>{children}</CardContent>
    </Card>
  );
}
