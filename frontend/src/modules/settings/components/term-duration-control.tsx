"use client";

import { Minus, Plus, Sliders } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Separator } from "@/shared/components/ui/separator";
import { cn } from "@/shared/utils/utils";

const MIN_WEEKS = 1;
const MAX_WEEKS = 52;

const TERM_PRESETS = [
  {
    name: "Standard CHED Semester",
    weeks: 18,
    desc: "18 weeks · Midterm & Finals followed by dedicated Care Weeks",
  },
  {
    name: "Extended Semester",
    weeks: 19,
    desc: "19 weeks · 1 orientation week, exams & 2 dedicated Care Weeks",
  },
];

interface TermDurationControlProps {
  weeks: number;
  onChange: (weeks: number) => void;
}

export function TermDurationControl({ weeks, onChange }: TermDurationControlProps) {
  // The backend rejects anything outside 1..52, so keep the draft inside the
  // same range the steppers already enforce — clearing the input would otherwise
  // store 0 and display a value that cannot be saved.
  const setWeeks = (next: number) =>
    onChange(Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, next)));

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="term-weeks" className="text-sm font-medium">
            Term Duration (Weeks)
          </Label>
          <span className="text-xs font-mono font-medium text-foreground">
            {weeks} weeks scheduled
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={() => setWeeks(weeks - 1)}
            disabled={weeks <= MIN_WEEKS}
          >
            <Minus className="size-4" />
          </Button>

          <Input
            id="term-weeks"
            type="number"
            min={MIN_WEEKS}
            max={MAX_WEEKS}
            value={weeks}
            onChange={(e) => setWeeks(Number(e.target.value))}
            className="h-9 text-center font-semibold text-foreground tabular-nums"
          />

          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={() => setWeeks(weeks + 1)}
            disabled={weeks >= MAX_WEEKS}
          >
            <Plus className="size-4" />
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">
          Calculates weekly ILO distribution, lecture/lab hour allotments, and automatic care-week insertion.
        </p>
      </div>

      <Separator />

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wider">
          <Sliders className="size-3.5 text-primary" />
          <span>Term Duration Presets</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {TERM_PRESETS.map((preset) => {
            const isSelected = weeks === preset.weeks;
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => onChange(preset.weeks)}
                className={cn(
                  "flex flex-col items-start p-3 rounded-lg border text-left transition-colors",
                  isSelected
                    ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary/20"
                    : "border-border bg-card/50 text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                )}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-semibold text-foreground">
                    {preset.name}
                  </span>
                  <Badge
                    variant={isSelected ? "default" : "secondary"}
                    className="text-xs px-1.5 py-0 h-4"
                  >
                    {preset.weeks}w
                  </Badge>
                </div>
                <span className="text-xs text-muted-foreground mt-1 line-clamp-1">
                  {preset.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
