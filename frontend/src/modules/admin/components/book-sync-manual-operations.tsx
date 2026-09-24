"use client";

import { CloudDownload, Cpu, Play } from "lucide-react";
import { cn } from "@/shared/utils/utils";

import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/components/ui/alert-dialog";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import type { SyncMonitorSnapshot } from "@/modules/admin/actions/get-sync-monitor.action";
import { BACKFILL_PHASES, SOURCE_LABELS } from "./book-sync-model";
import type { BookSyncController } from "./use-book-sync-monitor";

export function BookSyncManualOperations({
  controller,
  snapshot,
}: {
  controller: BookSyncController;
  snapshot: SyncMonitorSnapshot;
}) {
  const { schedule } = snapshot.overview;
  const {
    isRunning,
    selectedSources,
    toggleSource,
    fullScan,
    setFullScan,
    startPageValue,
    setStartPageValue,
    isTriggering,
    handleTrigger,
    selectedPhases,
    togglePhase,
    setSelectedPhases,
    isBackfilling,
    handleBackfill,
  } = controller;

  return (
    <DashboardCard
      size="sm"
      title="Manual Operations"
      description="Trigger targeted catalog ingestion or backfill data enrichment"
    >
      <Tabs defaultValue="sync" className="w-full">
        <TabsList className="grid w-full grid-cols-2 mb-4">
          <TabsTrigger value="sync" className="gap-1.5 text-xs">
            <CloudDownload className="size-3.5" />
            Catalog Ingestion
          </TabsTrigger>
          <TabsTrigger value="backfill" className="gap-1.5 text-xs">
            <Cpu className="size-3.5" />
            Data Enrichment
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Catalog Sync */}
        <TabsContent value="sync" className="flex flex-col gap-4 mt-0">
          <div className="flex flex-col gap-2">
            <Label className="text-xs font-semibold text-foreground">Target Data Sources</Label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {Object.entries(SOURCE_LABELS).map(([value, label]) => {
                const isChecked = selectedSources.includes(value);
                return (
                  <label
                    key={value}
                    htmlFor={`sync-source-${value}`}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-xs transition-colors",
                      isChecked
                        ? "border-primary bg-primary/5 text-foreground font-medium"
                        : "border-border/60 hover:bg-muted/50 text-muted-foreground",
                      isRunning && "opacity-50 cursor-not-allowed"
                    )}
                  >
                    <Checkbox
                      id={`sync-source-${value}`}
                      checked={isChecked}
                      onCheckedChange={() => toggleSource(value)}
                      disabled={isRunning}
                    />
                    <span className="truncate">{label}</span>
                  </label>
                );
              })}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {selectedSources.length === 0
                ? "No source selected — will scan all default configured sources."
                : `Selected: ${selectedSources.map((s) => SOURCE_LABELS[s] ?? s).join(", ")}`}
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="sync-full-scan" className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                <Checkbox
                  id="sync-full-scan"
                  checked={fullScan}
                  onCheckedChange={(checked) => setFullScan(checked === true)}
                  disabled={isRunning}
                />
                Full Koha Catalog Sweep
              </label>
            </div>

            <div className="flex items-center gap-3">
              <Label htmlFor="koha-start-page" className="text-xs text-muted-foreground whitespace-nowrap">
                Start from page:
              </Label>
              <Input
                id="koha-start-page"
                type="number"
                min={1}
                max={500}
                value={startPageValue}
                onChange={(e) => setStartPageValue(e.target.value)}
                disabled={isRunning}
                className="w-20 h-8 text-xs"
              />
              <span className="text-[11px] text-muted-foreground">
                of ~450 · Nightly cursor: page {schedule.kohaSweepPage ?? 1}
              </span>
            </div>
          </div>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="sm" disabled={isRunning || isTriggering} className="w-full gap-2">
                <Play className="size-3.5 fill-current" />
                {isRunning ? "Sync in progress..." : "Start Catalog Ingestion"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Start book sync?</AlertDialogTitle>
                <AlertDialogDescription>
                  This fetches books from{" "}
                  {(selectedSources.length > 0
                    ? selectedSources
                    : schedule.sources
                  )
                    .map((s) => SOURCE_LABELS[s] ?? s)
                    .join(", ")}
                  , then enriches descriptions, search fields, and embeddings.
                  The run continues in the background and appears in the job history below.
                  {fullScan && (
                    <span className="mt-2 block font-medium text-foreground">
                      Full catalog scan reads the ~45,000-item Koha catalog page by page from
                      page {Number(startPageValue) || 1} — it can run for hours. Use Stop to end it
                      at any point.
                    </span>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => void handleTrigger()}>
                  Start sync
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </TabsContent>

        {/* Tab 2: Data Enrichment */}
        <TabsContent value="backfill" className="flex flex-col gap-4 mt-0">
          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-0.5">
              <Label className="text-xs font-semibold text-foreground">Enrichment Phases</Label>
              <p className="text-[11px] text-muted-foreground">
                Re-run AI and text enrichment on stored records without re-fetching APIs.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSelectedPhases(BACKFILL_PHASES.map((p) => p.value))}
                className="text-primary hover:underline text-[11px]"
                disabled={isRunning}
              >
                Select all
              </button>
              <span className="text-muted-foreground/50">·</span>
              <button
                type="button"
                onClick={() => setSelectedPhases([])}
                className="text-muted-foreground hover:text-foreground text-[11px]"
                disabled={isRunning}
              >
                Clear
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {BACKFILL_PHASES.map((phase) => {
              const isChecked = selectedPhases.includes(phase.value);
              return (
                <label
                  key={phase.value}
                  htmlFor={`backfill-phase-${phase.value}`}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-xs transition-colors",
                    isChecked
                      ? "border-primary bg-primary/5 text-foreground font-medium"
                      : "border-border/60 hover:bg-muted/50 text-muted-foreground",
                    isRunning && "opacity-50 cursor-not-allowed"
                  )}
                >
                  <Checkbox
                    id={`backfill-phase-${phase.value}`}
                    checked={isChecked}
                    onCheckedChange={() => togglePhase(phase.value)}
                    disabled={isRunning}
                  />
                  <span>{phase.label}</span>
                </label>
              );
            })}
          </div>

          <Button
            size="sm"
            variant="default"
            onClick={() => void handleBackfill()}
            disabled={isRunning || isBackfilling || selectedPhases.length === 0}
            className="w-full gap-2"
          >
            <Cpu className="size-3.5" />
            {isRunning
              ? "Sync in progress..."
              : isBackfilling
                ? "Starting..."
                : `Run Selected Phases (${selectedPhases.length})`}
          </Button>
        </TabsContent>
      </Tabs>
    </DashboardCard>
  );
}
