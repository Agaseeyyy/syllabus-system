"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2, RefreshCw, Eye, Search, ExternalLink } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Badge } from "@/shared/components/ui/badge";
import { Spinner } from "@/shared/components/ui/spinner";
import { toast } from "sonner";
import { cn } from "@/shared/utils/utils";
import { RepositoryDocumentViewer } from "@/shared/components/document-viewer/repository-document-viewer";
import { useRepositoryItems, useRepositoryPreview } from "@/modules/repository";
import {
  RepositorySyllabusListItem,
  type RepositoryItem,
} from "@/modules/syllabus/components/repository-syllabus-list-item";
import { createRevisionDraft } from "@/modules/syllabus/actions/create-revision-draft.action";
import { ProgramOutcomesReviewPanel } from "./program-outcomes-review-panel";
import type { ProgramOutcome, Template } from "@/shared/types/template";

export function ReviseFromRepositoryDialog({
  triggerLabel = "Revise from Repository",
  hideLabelOnMobile = false,
  variant = "default",
  className,
  courseId,
  curriculumId,
  templates,
  onSuccess,
  sharedTemplateId,
}: {
  triggerLabel?: string;
  hideLabelOnMobile?: boolean;
  variant?: "default" | "outline" | "secondary";
  className?: string;
  courseId?: string;
  curriculumId?: string;
  templates?: Template[];
  onSuccess?: (syllabusId: string) => void;
  sharedTemplateId?: string | null;
}) {
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();

  const [open, setOpen] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [instruction, setInstruction] = useState("");
  const [isPending, startTransition] = useTransition();

  // Target template for the revision (like the import flow): defaults to the
  // active template; the PO catalog and document structure come from it.
  const templates_ = templates ?? [];
  const defaultTemplateId =
    templates_.find((t) => t.status?.toLowerCase() === "active")?.id ??
    templates_[0]?.id ??
    "";
  const [pickedTemplateId, setPickedTemplateId] = useState("");
  const templateId = sharedTemplateId || pickedTemplateId || defaultTemplateId;

  // Post-creation PO review, same pattern as the import flow: the revision
  // draft inherits the source's POs; the instructor adjusts before navigating.
  const [poReview, setPoReview] = useState<{
    syllabusId: string;
    contents: Record<string, unknown>;
    availableOutcomes: ProgramOutcome[];
    preselectedIds: string[];
  } | null>(null);

  const finishNavigation = (syllabusId: string) => {
    setOpen(false);
    setPoReview(null);
    setPickedId(null);
    setInstruction("");
    if (onSuccess) onSuccess(syllabusId);
    else if (syllabusId) router.push(detailHref(syllabusId, { edit: true }));
    else router.refresh();
  };

  const {
    items,
    hasMore,
    isLoadingMore,
    isSearching,
    isEmpty,
    loadMore,
    search,
    setSearch,
  } = useRepositoryItems({ enabled: open });

  // The list lives in a ScrollArea whose viewport is the real scroller; the
  // IntersectionObserver must use it as `root` or it never fires.
  const listRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;

    const root = listRef.current?.querySelector<HTMLElement>(
      "[data-slot='scroll-area-viewport']",
    ) ?? null;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { root, rootMargin: "250px" },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMore, open]);

  // Effective selection: user pick, else the first loaded item.
  const selectedId = pickedId ?? items[0]?.id ?? null;

  // Load actual PDF document for the currently selected repository syllabus
  const {
    buffer: pdfBuffer,
    loading: pdfLoading,
    error: pdfError,
  } = useRepositoryPreview(open ? (selectedId ?? undefined) : undefined);

  const selected: RepositoryItem | undefined = items.find((i) => i.id === selectedId);

  const handleGenerate = () => {
    if (!selectedId) {
      toast.error("Select a repository syllabus first.");
      return;
    }
    startTransition(async () => {
      try {
        const result = await createRevisionDraft({
          sourceRepositoryId: selectedId,
          ...(courseId ? { courseId } : {}),
          ...(curriculumId ? { curriculumId } : {}),
          ...(templateId ? { templateId } : {}),
          ...(instruction.trim() ? { instruction: instruction.trim() } : {}),
        });

        if (!result.ok) {
          throw new Error(result.error || "Could not generate revision. Try again.");
        }

        const newId = result.syllabusId;
        if (!newId) {
          router.refresh();
          return;
        }

        toast.success("Created revision draft.", {
          description: "Review the program outcomes before continuing.",
        });

        // The checkbox list is always the selected template's PO catalog; the
        // repo source's POs only determine which ones come pre-checked
        // (matched by text server-side, since ids differ across templates).
        const available = result.programOutcomes ?? [];
        const storedIds = new Set((result.selectedProgramOutcomes ?? []).map((p) => p.id));
        if (available.length > 0) {
          setPoReview({
            syllabusId: newId,
            contents: result.contents ?? {},
            availableOutcomes: available,
            preselectedIds: available.filter((o) => storedIds.has(o.id)).map((o) => o.id),
          });
          return;
        }

        finishNavigation(newId);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        toast.error(msg || "Revision failed. Try again.");
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setPickedId(null);
          setInstruction("");
          setPoReview(null);
          setPickedTemplateId("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant={variant}
          aria-label={hideLabelOnMobile ? triggerLabel : undefined}
          title={hideLabelOnMobile ? triggerLabel : undefined}
          className={cn("", className)}
        >
          <RefreshCw className="h-4 w-4" />
          <span className={hideLabelOnMobile ? "hidden sm:inline" : undefined}>
            {triggerLabel}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-6xl w-(--width-dialog-near) h-dvh max-h-none sm:h-(--height-dialog) sm:max-h-(--max-height-dialog) flex flex-col overflow-hidden">
        {/* Header */}
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center">
            <FileText className="h-5 w-5 text-primary" />
            Revise from Repository
          </DialogTitle>
          <DialogDescription>
            Select an approved syllabus from the repository to use as the base for revision.
          </DialogDescription>
        </DialogHeader>

        {poReview ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1 pb-1">
            <ProgramOutcomesReviewPanel
              syllabusId={poReview.syllabusId}
              contents={poReview.contents}
              availableOutcomes={poReview.availableOutcomes}
              preselectedIds={poReview.preselectedIds}
              keepLabel="Keep source POs"
              hint="The revision inherited the source syllabus's program outcomes. Adjust the selection, then continue to the syllabus workspace."
              onFinish={finishNavigation}
            />
          </div>
        ) : (
          <>
            {/* Body (Split View) — fixed-height grid; each column owns its scroller */}
            <div className="flex min-h-0 flex-1 flex-col divide-y overflow-hidden bg-background sm:grid sm:grid-cols-12 sm:grid-rows-1 sm:divide-x sm:divide-y-0">
          {/* Left Column: Repository Syllabi List */}
          <div ref={listRef} className="flex h-2/5 shrink-0 flex-col overflow-hidden bg-muted/15 sm:col-span-4 sm:h-auto sm:min-h-0 sm:shrink">
            <div className="p-3 border-b bg-background">
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>
                    <Search />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search by code, title, year..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </InputGroup>
            </div>

            {/* Radix sets position:relative inline on ScrollArea.Root, so it can only be
                sized by a definite parent height: absolute box -> h-full -> size-full viewport. */}
            <div className="relative min-h-0 flex-1 overflow-hidden">
              <div className="absolute inset-0">
                <ScrollArea className="h-full">
                {isEmpty ? (
                  <div className="text-xs text-muted-foreground text-center py-20 px-4">
                    {search ? "No matches for search." : "No approved syllabi in repository."}
                  </div>
                ) : (
                  <div className="space-y-2 p-3">
                    {items.map((it) => (
                      <RepositorySyllabusListItem
                        key={it.id}
                        item={it}
                        isSelected={selectedId === it.id}
                        onSelect={() => setPickedId(it.id)}
                      />
                    ))}
                    {isLoadingMore || isSearching ? (
                      <div className="flex items-center justify-center py-3 text-xs text-muted-foreground gap-2">
                        <Spinner className="size-3.5" />
                        Loading…
                      </div>
                    ) : null}
                    {/* Sentinel for infinite scroll */}
                    {hasMore ? <div ref={sentinelRef} className="h-4 w-full" /> : null}
                </div>
              )}
                </ScrollArea>
              </div>
            </div>

            {selected ? (
              <div className="p-3 border-t bg-background shrink-0 text-xs">
                <div className="font-semibold text-foreground truncate">
                  {selected.title}
                </div>
                <div className="text-muted-foreground text-xs mt-0.5">
                  Selected • {selected.academicYear} • {selected.semester}
                </div>
              </div>
            ) : null}
          </div>

          {/* Right Column: PDF Preview & Instructions */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background sm:col-span-8">
            {/* Preview Toolbar */}
            <div className="px-4 py-2.5 border-b bg-muted/10 flex items-center justify-between shrink-0">
              <span className="text-xs font-semibold flex items-center gap-2 text-foreground">
                <Eye className="h-3.5 w-3.5 text-primary" /> Actual PDF Preview
              </span>
              {selected ? (
                <div className="flex items-center gap-2">
                  <Badge variant="outline" normal>
                    {selected.courseCode} ({selected.academicYear})
                  </Badge>
                  <Button variant="ghost" size="icon-xs" asChild title="Open PDF in new tab">
                    <a
                      href={`/pdf/repository/${selected.id}/preview`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                </div>
              ) : null}
            </div>

            {/* Document Viewer Area */}
            <div className="flex-1 min-h-0 bg-muted/30 relative overflow-hidden">
              {!selectedId ? (
                <div className="flex flex-col items-center justify-center h-full text-xs text-muted-foreground gap-2">
                  <FileText className="h-8 w-8 opacity-40" />
                  Select a syllabus from the list to preview the document.
                </div>
              ) : (
                <RepositoryDocumentViewer
                  bufferData={pdfBuffer}
                  isLoading={pdfLoading}
                  error={pdfError}
                />
              )}
            </div>

            {/* Revision Instructions Input */}
            <div className="p-4 border-t bg-background shrink-0 space-y-1.5">
              <Label htmlFor="revision-instruction">
                Revision Instructions (Optional)
              </Label>
              <Textarea
                id="revision-instruction"
                placeholder="Type instructions (for example: Update for new academic year, align with OBE guidelines, update references)…"
                rows={2}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                className="resize-none"
              />
              <p className="text-xs text-muted-foreground">
                Instructions guide the AI. The system keeps approved syllabus text as the base.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <DialogFooter className="shrink-0">
          <div className="mr-auto flex min-w-0 items-center gap-2">
            <Label htmlFor="revision-template" className="shrink-0">
              Template
            </Label>
            {sharedTemplateId ? <p className="text-sm text-muted-foreground">Shared CCS template</p> : <Select value={templateId} onValueChange={setPickedTemplateId}>
              <SelectTrigger id="revision-template" className="h-8 w-56">
                <SelectValue placeholder="Select template" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {templates_.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                      {t.status?.toLowerCase() === "active" ? "" : ` (${t.status})`}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>}
          </div>
          <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleGenerate}
            disabled={!selectedId || isPending}
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {isPending ? "Generating revision…" : "Generate Revision"}
          </Button>
        </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
