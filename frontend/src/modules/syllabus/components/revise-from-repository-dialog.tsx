"use client";

import { useEffect, useState, useTransition } from "react";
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
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Badge } from "@/shared/components/ui/badge";
import { toast } from "sonner";
import { cn } from "@/shared/utils/utils";
import { RepositoryDocumentViewer } from "@/shared/components/document-viewer/repository-document-viewer";
import { useRepositoryPreview } from "@/modules/repository/hooks/use-repository-preview";

type RepositoryItem = {
  id: string;
  courseCode: string;
  title: string;
  academicYear: string;
  semester: string;
  yearLevel?: number;
  courses?: { id?: string; courseCode: string; title: string };
  curriculum?: { name: string };
  createdAt?: string;
  contents?: unknown;
};

export function ReviseFromRepositoryDialog({
  triggerLabel = "Revise from Repository",
  variant = "default",
  className,
  courseId,
  curriculumId,
  onSuccess,
}: {
  triggerLabel?: string;
  variant?: "default" | "outline" | "secondary";
  className?: string;
  courseId?: string;
  curriculumId?: string;
  onSuccess?: (syllabusId: string) => void;
}) {
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<RepositoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [instruction, setInstruction] = useState("");
  const [isPending, startTransition] = useTransition();

  // Load actual PDF document for the currently selected repository syllabus
  const {
    buffer: pdfBuffer,
    loading: pdfLoading,
    error: pdfError,
  } = useRepositoryPreview(selectedId ?? undefined);

  useEffect(() => {
    if (!open) {
      setSelectedId(null);
      setInstruction("");
      return;
    }
    setLoading(true);
    fetch("/api/v1/repository?paginate=false", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        const list: RepositoryItem[] = Array.isArray(data) ? data : data?.items ?? data?.resources ?? data?.data ?? [];
        setItems(list);

        // Auto-select matching course if provided, otherwise first item
        if (list.length > 0 && !selectedId) {
          const match = courseId
            ? list.find((it) => it.courses?.id === courseId || it.courseCode === courseId)
            : null;
          setSelectedId(match ? match.id : list[0].id);
        }
      })
      .catch(() => {
        toast.error("Could not load repository syllabi. Try again.");
      })
      .finally(() => setLoading(false));
  }, [open, courseId]);

  const filtered = items.filter((it) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      it.courseCode?.toLowerCase().includes(q) ||
      it.title?.toLowerCase().includes(q) ||
      it.academicYear?.toLowerCase().includes(q) ||
      it.courses?.title?.toLowerCase().includes(q) ||
      it.courses?.courseCode?.toLowerCase().includes(q)
    );
  });

  const selected = items.find((i) => i.id === selectedId);

  const handleGenerate = () => {
    if (!selectedId) {
      toast.error("Select a repository syllabus first.");
      return;
    }
    startTransition(async () => {
      try {
        const body: Record<string, unknown> = {
          sourceRepositoryId: selectedId,
          isRevision: true,
        };
        if (courseId) body.courseId = courseId;
        if (curriculumId) body.curriculumId = curriculumId;
        if (instruction.trim()) body.instruction = instruction.trim();

        // Primary: POST /api/v1/syllabus/draft?sourceRepositoryId= (createDraftFromRepository
        // creates a NEW draft revised from the approved source)
        let res = await fetch(
          `/api/v1/syllabus/draft?sourceRepositoryId=${encodeURIComponent(selectedId)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );

        // Fallback: POST /api/v1/syllabus/revise (LLM Revise prompt on an existing syllabus)
        if (!res.ok && res.status === 404) {
          res = await fetch("/api/v1/syllabus/revise", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...body, syllabusId: selectedId }),
          });
        }

        if (!res.ok) {
          const txt = await res.text().catch(() => res.statusText);
          let msg = txt;
          try {
            const j = JSON.parse(txt);
            msg = j?.error || j?.message || txt;
          } catch {}
          throw new Error(msg || "Could not generate revision. Try again.");
        }

        const data = await res.json().catch(() => ({}));
        const newId = data?.resources?.id ?? data?.id ?? data?.syllabus?.id;

        toast.success("Created revision draft.", {
          description: "Loaded approved syllabus structure and content as the base.",
        });

        setOpen(false);
        if (onSuccess && newId) onSuccess(newId);
        else if (newId) router.push(detailHref(newId));
        else router.refresh();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        toast.error(msg || "Revision failed. Try again.");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} className={cn("gap-2", className)}>
          <RefreshCw className="h-4 w-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-6xl w-[95vw] h-[85vh] max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden">
        {/* Header */}
        <DialogHeader className="px-6 py-4 border-b shrink-0 bg-background">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <FileText className="h-5 w-5 text-primary" />
            Revise from Repository
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Select an approved syllabus from the repository to use as the base for revision.
          </DialogDescription>
        </DialogHeader>

        {/* Body (Split View) */}
        <div className="grid grid-cols-12 flex-1 min-h-0 divide-x bg-background overflow-hidden">
          {/* Left Column: Repository Syllabi List */}
          <div className="col-span-4 flex flex-col min-h-0 bg-muted/15">
            <div className="p-3 border-b bg-background">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search by code, title, year..."
                  className="pl-8 h-8 text-xs bg-muted/30"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <ScrollArea className="flex-1 min-h-0 p-3">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-20 gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Loading approved syllabi…
                </div>
              ) : filtered.length === 0 ? (
                <div className="text-xs text-muted-foreground text-center py-20 px-4">
                  {items.length === 0 ? "No approved syllabi in repository." : "No matches for search."}
                </div>
              ) : (
                <div className="space-y-2">
                  {filtered.map((it) => {
                    const isSelected = selectedId === it.id;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => setSelectedId(it.id)}
                        className={cn(
                          "w-full text-left p-3 rounded-lg border text-xs transition-all cursor-pointer",
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary shadow-xs"
                            : "bg-card hover:bg-accent/60 border-border text-foreground",
                        )}
                      >
                        <div className="font-semibold text-sm truncate">
                          {it.courses?.courseCode || it.courseCode} — {it.courses?.title || it.title}
                        </div>
                        <div
                          className={cn(
                            "flex items-center gap-2 mt-2 text-xs",
                            isSelected ? "text-primary-foreground/90" : "text-muted-foreground",
                          )}
                        >
                          <Badge
                            variant={isSelected ? "secondary" : "outline"}
                            className="text-xs px-1.5 py-0 font-normal"
                          >
                            {it.academicYear}
                          </Badge>
                          <span className="truncate">{it.semester || it.curriculum?.name || ""}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>

            {selected ? (
              <div className="p-3 border-t bg-background shrink-0 text-xs">
                <div className="font-semibold text-foreground truncate">
                  {selected.courses?.title || selected.title}
                </div>
                <div className="text-muted-foreground text-xs mt-0.5">
                  Selected • {selected.academicYear} • {selected.semester}
                </div>
              </div>
            ) : null}
          </div>

          {/* Right Column: PDF Preview & Instructions */}
          <div className="col-span-8 flex flex-col min-h-0 bg-background overflow-hidden">
            {/* Preview Toolbar */}
            <div className="px-4 py-2.5 border-b bg-muted/10 flex items-center justify-between shrink-0">
              <span className="text-xs font-semibold flex items-center gap-2 text-foreground">
                <Eye className="h-3.5 w-3.5 text-primary" /> Actual PDF Preview
              </span>
              {selected ? (
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-xs font-normal">
                    {selected.courses?.courseCode || selected.courseCode} ({selected.academicYear})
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
              <Label htmlFor="revision-instruction" className="text-xs font-medium">
                Revision Instructions (Optional)
              </Label>
              <Textarea
                id="revision-instruction"
                placeholder="Type instructions (for example: Update for new academic year, align with OBE guidelines, update references)…"
                rows={2}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                className="text-xs resize-none"
              />
              <p className="text-xs text-muted-foreground">
                Instructions guide the AI. The system keeps approved syllabus text as the base.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <DialogFooter className="m-0! px-6 py-3.5 border-t shrink-0 bg-muted/20 flex flex-row items-center justify-end gap-2 sm:justify-end">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleGenerate}
            disabled={!selectedId || isPending}
            className="gap-2"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {isPending ? "Generating revision…" : "Generate Revision"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
