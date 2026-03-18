"use client";

import * as React from "react";
import { motion } from "motion/react";
import { CircleAlert, FileText, Settings2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AiFlags } from "../types";
import { staggerContainer, cardItem, fadeSlideUp } from "@/lib/animations";

// ─── Props ────────────────────────────────────────────────────────────────────

interface SettingsStepProps {
  aiEnabled: boolean;
  setAiEnabled: (v: boolean) => void;
  template: string;
  setTemplate: (v: string) => void;
  aiFlags: AiFlags;
  setAiFlags: React.Dispatch<React.SetStateAction<AiFlags>>;
}

// ─── AI checkbox items config ─────────────────────────────────────────────────

const AI_CHECKBOX_ITEMS: {
  key: keyof AiFlags;
  label: string;
  desc: string;
}[] = [
  {
    key: "clo",
    label: "Suggest Course Outcomes",
    desc: "Generates CLOs aligned with program goals",
  },
  {
    key: "matrix",
    label: "Populate Learning Matrix",
    desc: "Drafts weekly topics and teaching activities",
  },
  {
    key: "refs",
    label: "Verify References",
    desc: "Checks for latest edition textbooks online",
  },
];

// ─── SettingsStep ─────────────────────────────────────────────────────────────

export function SettingsStep({
  aiEnabled,
  setAiEnabled,
  template,
  setTemplate,
  aiFlags,
  setAiFlags,
}: SettingsStepProps) {
  return (
    <Card className="border-border shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-3 text-2xl font-bold">
          <div className="size-9 rounded-lg bg-primary/15 text-primary grid place-items-center shrink-0">
            <Settings2 className="size-5" />
          </div>
          Settings & AI Preferences
        </CardTitle>
        <p className="text-muted-foreground text-sm leading-relaxed mt-1">
          Finalize your document settings and configure how AI should assist you
          in drafting this syllabus.
        </p>
      </CardHeader>

      <CardContent className="grid xl:grid-cols-2 gap-5 pt-2">
        {/* ── Left column: Template settings ── */}
        <motion.div
          className="space-y-4"
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
        >
          <motion.div variants={cardItem} className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">
              Syllabus Template
            </label>
            <Select value={template} onValueChange={setTemplate}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Standard OBE Syllabus (2024)">
                  Standard OBE Syllabus (2024)
                </SelectItem>
                <SelectItem value="CHED Outcomes-Based">
                  CHED Outcomes-Based
                </SelectItem>
                <SelectItem value="Institutional Custom">
                  Institutional Custom
                </SelectItem>
              </SelectContent>
            </Select>
          </motion.div>

          {/* Template preview card */}
          <motion.div variants={cardItem}>
            <Card className="bg-card border-border">
              <CardContent className="p-4 flex items-start gap-3">
                <div className="size-11 rounded-md bg-secondary border border-border grid place-items-center text-muted-foreground shrink-0">
                  <FileText className="size-5" />
                </div>
                <div>
                  <div className="font-semibold text-sm text-foreground">
                    Template Preview
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    Includes standard CHED-compliant sections: Course Info,
                    Learning Outcomes, Time Table, and Assessment Matrix.
                  </p>
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* Disclaimer */}
          <motion.div
            variants={fadeSlideUp}
            className="rounded-xl border border-primary/25 bg-primary/8 p-4 flex items-start gap-3"
          >
            <div className="size-7 rounded-full bg-primary/20 text-primary grid place-items-center shrink-0 mt-0.5">
              <CircleAlert className="size-3.5" />
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              <span className="font-semibold text-foreground">Note: </span>
              AI-generated content is a draft. You will be able to review and
              edit all content before finalizing.
            </p>
          </motion.div>
        </motion.div>

        {/* ── Right column: AI Preferences ── */}
        <motion.div
          variants={fadeSlideUp}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.12 }}
        >
          <Card className="bg-primary/8 border-primary/25">
            <CardContent className="p-5 space-y-5">
              {/* Header row */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <Sparkles className="size-5 text-primary mt-0.5 shrink-0" />
                  <div>
                    <h4 className="font-bold text-base text-foreground">
                      AI Drafting Preferences
                    </h4>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      Select which sections you&apos;d like the AI to help generate
                      based on the course description.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Switch checked={aiEnabled} onCheckedChange={setAiEnabled} />
                  <span className="text-xs font-medium text-foreground">
                    Enable AI
                  </span>
                </div>
              </div>

              {/* Checkbox items */}
              <motion.div
                className="space-y-2.5"
                variants={staggerContainer}
                initial="hidden"
                animate="visible"
              >
                {AI_CHECKBOX_ITEMS.map((item) => (
                  <motion.label
                    key={item.key}
                    variants={cardItem}
                    whileHover={aiEnabled ? { scale: 1.01 } : {}}
                    className={cn(
                      "flex items-start gap-3 rounded-lg border border-border bg-card p-3 transition-colors",
                      !aiEnabled && "opacity-50 cursor-not-allowed",
                      aiEnabled && "cursor-pointer",
                      aiEnabled && aiFlags[item.key] && "border-primary/40 bg-primary/5",
                    )}
                  >
                    <Checkbox
                      className="mt-0.5"
                      checked={aiFlags[item.key]}
                      onCheckedChange={(v) =>
                        setAiFlags((prev) => ({ ...prev, [item.key]: !!v }))
                      }
                      disabled={!aiEnabled}
                    />
                    <div>
                      <div className="text-sm font-semibold text-foreground">
                        {item.label}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {item.desc}
                      </div>
                    </div>
                  </motion.label>
                ))}
              </motion.div>
            </CardContent>
          </Card>
        </motion.div>
      </CardContent>
    </Card>
  );
}
