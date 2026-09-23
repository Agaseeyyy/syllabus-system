import { Server } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { cn } from "@/shared/utils/utils";

const RUNTIME_FACTS = [
  { label: "Host Institution", value: "Camarines Sur Polytechnic Colleges", mono: false },
  { label: "Campus Location", value: "Nabua, Camarines Sur", mono: false },
  { label: "Application Build", value: "v0.1.0-production", mono: true },
  { label: "Database Engine", value: "PostgreSQL 18", mono: false },
  { label: "Authentication Protocol", value: "CSPC Email (Google OAuth)", mono: false },
  { label: "Server Timezone", value: "Asia/Manila (PHT, UTC+8)", mono: true },
];

/** Static disclosure, so it stays on the server and out of the client bundle. */
export function RuntimeEnvironmentCard() {
  return (
    <Card className="border-border shadow-xs">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Server className="size-4 text-primary" />
          <CardTitle className="text-base font-semibold">
            Runtime Environment & Identity
          </CardTitle>
        </div>
        <CardDescription>
          Server runtime specifications and host institution profile.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {RUNTIME_FACTS.map((fact, index) => (
          <div
            key={fact.label}
            className={cn(
              "flex items-center justify-between py-2",
              index < RUNTIME_FACTS.length - 1 && "border-b border-border",
            )}
          >
            <span className="text-muted-foreground">{fact.label}</span>
            <span
              className={
                fact.mono
                  ? "font-mono text-xs text-foreground"
                  : "font-medium text-foreground"
              }
            >
              {fact.value}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
