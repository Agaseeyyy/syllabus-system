"use client";

import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Switch } from "@/shared/components/ui/switch";
import type { SyncMonitorSnapshot } from "@/modules/admin/actions/get-sync-monitor.action";
import { WEEKDAYS, type ScheduleFrequency } from "./book-sync-model";
import type { BookSyncController } from "./use-book-sync-monitor";

export function BookSyncScheduleCard({
  controller,
  snapshot,
}: {
  controller: BookSyncController;
  snapshot: SyncMonitorSnapshot;
}) {
  const { schedule } = snapshot.overview;
  const {
    frequency,
    setFrequency,
    timeValue,
    setTimeValue,
    weekdayValue,
    setWeekdayValue,
    monthDayValue,
    setMonthDayValue,
    customCron,
    setCustomCron,
    cronValue,
    enabledValue,
    setEnabledValue,
    isSavingSchedule,
    handleSaveSchedule,
  } = controller;

  return (
    <DashboardCard
      size="sm"
      title="Automated Schedule"
      description="Cron-based automated nightly sync"
      action={
        <div className="flex items-center gap-2">
          <Label htmlFor="sync-enabled" className="text-xs font-normal text-muted-foreground cursor-pointer">
            {enabledValue ? "Enabled" : "Disabled"}
          </Label>
          <Switch
            id="sync-enabled"
            checked={enabledValue}
            onCheckedChange={setEnabledValue}
            aria-label="Run automatically"
          />
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-2">
            <Select value={frequency} onValueChange={(v) => setFrequency(v as ScheduleFrequency)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Frequency" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="daily">Daily</SelectItem>
                <SelectItem value="weekly">Weekly</SelectItem>
                <SelectItem value="monthly">Monthly</SelectItem>
                <SelectItem value="custom">Custom (cron)</SelectItem>
              </SelectContent>
            </Select>
            {frequency === "daily" && (
              <div className="flex items-center gap-2">
                <Label className="text-xs text-muted-foreground shrink-0">Time</Label>
                <Input
                  type="time"
                  value={timeValue}
                  onChange={(e) => setTimeValue(e.target.value)}
                  className="flex-1"
                />
                <span className="text-xs text-muted-foreground shrink-0">{schedule.timezone}</span>
              </div>
            )}
            {frequency === "weekly" && (
              <div className="flex items-center gap-2">
                <Select value={weekdayValue} onValueChange={setWeekdayValue}>
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder="Day" />
                  </SelectTrigger>
                  <SelectContent>
                    {WEEKDAYS.map((d) => (
                      <SelectItem key={d.value} value={d.value}>
                        {d.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="time"
                  value={timeValue}
                  onChange={(e) => setTimeValue(e.target.value)}
                  className="flex-1"
                />
              </div>
            )}
            {frequency === "monthly" && (
              <div className="flex items-center gap-2">
                <Label className="text-xs text-muted-foreground shrink-0">Day</Label>
                <Input
                  type="number"
                  min={1}
                  max={31}
                  value={monthDayValue}
                  onChange={(e) => setMonthDayValue(e.target.value)}
                  className="w-20"
                />
                <Input
                  type="time"
                  value={timeValue}
                  onChange={(e) => setTimeValue(e.target.value)}
                  className="flex-1"
                />
              </div>
            )}
            {frequency === "custom" && (
              <div className="flex items-center gap-2">
                <Input
                  value={customCron}
                  onChange={(e) => setCustomCron(e.target.value)}
                  placeholder="0 3 * * *"
                  className="font-mono text-xs flex-1"
                />
                <span className="text-xs text-muted-foreground shrink-0">cron</span>
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {frequency !== "custom" ? `Runs ${frequency} at ${timeValue} · ` : `Custom: `}
            <span className="font-mono text-foreground font-medium">{cronValue}</span>
            {` · ${schedule.timezone}`}
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => void handleSaveSchedule()}
          disabled={
            isSavingSchedule ||
            (enabledValue === schedule.enabled && cronValue === schedule.cronExpression)
          }
          className="w-full"
        >
          {isSavingSchedule ? "Saving..." : "Save Schedule"}
        </Button>
      </div>
    </DashboardCard>
  );
}
