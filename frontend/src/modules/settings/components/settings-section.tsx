import type { ReactNode } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";

type SettingsSectionProps = {
  /** Id of the section heading, used by the tab panel as `aria-labelledby`. */
  id: string;
  title: string;
  description: ReactNode;
  children: ReactNode;
  /** Action surface rendered as the card footer, e.g. the save bar. */
  footer?: ReactNode;
};

/**
 * One settings section: a single surface, a real h2, and one purpose line.
 * The heading lives inside `CardTitle` so the card keeps its own type scale
 * while the document outline gets a genuine h2.
 */
export function SettingsSection({
  id,
  title,
  description,
  children,
  footer,
}: SettingsSectionProps) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 id={id} className="text-base font-semibold tracking-tight">
              {title}
            </h2>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex min-w-0 flex-col gap-4">{children}</div>
        </CardContent>
        {footer}
      </Card>
    </section>
  );
}
