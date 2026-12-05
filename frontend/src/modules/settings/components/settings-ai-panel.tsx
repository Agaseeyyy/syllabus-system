import { Cpu, Info, ShieldCheck } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import {
  AiConfigForm,
  AiUsageCard,
  type AiPublicConfig,
  type AiUsageData,
} from "@/modules/admin";

interface SettingsAiPanelProps {
  aiConfig: AiPublicConfig | null;
  aiUsage?: AiUsageData | null;
  isAdmin: boolean;
}

/**
 * Server-rendered: the staff-facing view is pure presentation of `aiConfig`,
 * and the admin view delegates to the interactive form. Neither needs client state.
 */
export function SettingsAiPanel({ aiConfig, aiUsage = null, isAdmin }: SettingsAiPanelProps) {
  if (isAdmin) {
    if (!aiConfig) {
      return (
        <Card>
          <CardContent>
            <div className="flex items-center justify-center p-8">
              <p className="text-sm text-muted-foreground">
                Unable to load AI configuration. Check server environment.
              </p>
            </div>
          </CardContent>
        </Card>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        <AiConfigForm config={aiConfig} />
        <AiUsageCard data={aiUsage} />
      </div>
    );
  }

  // Safe view for Dean Staff / Program Chair (no secret keys or credentials exposed)
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Cpu className="size-4 text-primary" />
            <CardTitle>Active AI Generation Engine</CardTitle>
          </div>
          <CardDescription>
            Centralized language model powering automated syllabus drafts and topic alignment.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-4 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-border">
              <span className="text-muted-foreground">Active Provider</span>
              <span className="font-medium text-foreground capitalize">
                {aiConfig?.provider || "Default Provider"}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-border">
              <span className="text-muted-foreground">Model Architecture</span>
              <span className="font-mono text-xs text-foreground font-medium">
                {aiConfig?.model || "Configured in Environment"}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-border">
              <span className="text-muted-foreground">Operational Status</span>
              <Badge variant="outline" tint="success">
                Active & Available
              </Badge>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-muted-foreground">Credential Security</span>
              <span className="text-xs text-muted-foreground italic">Managed centrally by IT Administrator</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />
            <CardTitle>Institutional AI Policy</CardTitle>
          </div>
          <CardDescription>
            How AI assistance works in the syllabus workflow.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-3 text-xs text-muted-foreground">
            <p>
              AI assistance helps draft syllabus sections and instructional
              suggestions from the course information already defined by
              faculty and program chairs.
            </p>
            <p>
              Everything it produces is a starting point only. Faculty
              members and Program Chairs review, edit, and approve every
              section before final review and print approval.
            </p>
            <div className="flex items-start gap-2 p-3 rounded-lg bg-muted/50 border border-border mt-1">
              <Info className="size-4 text-primary shrink-0 mt-0.5" />
              <span>
                To request token quota updates or adjustments to the underlying model provider, please contact the campus IT Administrator.
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
