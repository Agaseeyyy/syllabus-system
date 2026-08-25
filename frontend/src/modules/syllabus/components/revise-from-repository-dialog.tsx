"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2, RefreshCw, Eye, Search } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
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

type RepositoryItem = {
  id: string;
  courseCode: string;
  title: string;
  academicYear: string;
  semester: string;
  yearLevel?: number;
  courses?: { courseCode: string; title: string };
  curriculum?: { name: string };
  createdAt?: string;
  contents?: unknown;
};

export function ReviseFromRepositoryDialog({
  triggerLabel = "Revise from Repository",
  variant = "default",
  courseId,
  curriculumId,
  onSuccess,
}: {
  triggerLabel?: string;
  variant?: "default" | "outline" | "secondary";
  courseId?: string;
  curriculumId?: string;
  onSuccess?: (syllabusId: string) => void;
}) {
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<RepositoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [instruction, setInstruction] = useState("");
  const [previewContents, setPreviewContents] = useState<unknown>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetch("/api/v1/repository", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.resources ?? data?.data ?? [];
        setItems(list);
      })
      .catch(() => {
        toast.error("Failed to load repository");
      })
      .finally(() => setLoading(false));
  }, [open, toast]);

  const filtered = items.filter((it) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      it.courseCode?.toLowerCase().includes(q) ||
      it.title?.toLowerCase().includes(q) ||
      it.academicYear?.toLowerCase().includes(q) ||
      it.courses?.title?.toLowerCase().includes(q)
    );
  });

  const selected = filtered.find((i) => i.id === selectedId) || items.find((i) => i.id === selectedId);

  const handlePreview = async (id: string) => {
    setPreviewLoading(true);
    try {
      const res = await fetch(`/api/v1/repository/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load preview");
      const data = await res.json();
      const contents = data?.resources?.contents ?? data?.contents ?? data;
      setPreviewContents(contents);
    } catch {
      toast.error("Preview failed");
    } finally {
      setPreviewLoading(false);
    }
  };

  useEffect(() => {
    if (selectedId) handlePreview(selectedId);
    else setPreviewContents(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const handleGenerate = () => {
    if (!selectedId) {
      toast.error("Please select a repository syllabus");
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
        // creates a NEW draft revised from the approved source — correct for the create page)
        let res = await fetch(`/api/v1/syllabus/draft?sourceRepositoryId=${encodeURIComponent(selectedId)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });

        // Fallback: POST /api/v1/syllabus/revise (LLM Revise prompt on an EXISTING syllabus)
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
          throw new Error(msg || "Failed to generate revision");
        }

        const data = await res.json().catch(() => ({}));
        const newId = data?.resources?.id ?? data?.id ?? data?.syllabus?.id;

        toast.success("Revision draft created", { description: "Old syllabus text was used as base for the revision." });

        setOpen(false);
        if (onSuccess && newId) onSuccess(newId);
        else if (newId) router.push(`/instructors/syllabi-list/${newId}`);
        else router.refresh();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        toast.error(msg || "Revision failed");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} className="gap-2">
          <RefreshCw className="h-4 w-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-5xl max-h-[85vh] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-2 shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Revise from Repository
          </DialogTitle>
          <DialogDescription>
            Select an approved repository syllabus to use as base. The revision will use the LLM <strong>Revise</strong> prompt (not regenerate) and include the old syllabus text as base.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 min-h-0 gap-4 px-6">
          {/* Picker */}
          <div className="flex flex-col w-[380px] shrink-0 border rounded-lg overflow-hidden">
            <div className="p-3 border-b bg-muted/30">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by code, title, year..."
                  className="pl-8 h-8"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2 space-y-1">
                {loading ? (
                  <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading approved syllabi…
                  </div>
                ) : filtered.length === 0 ? (
                  <div className="text-sm text-muted-foreground text-center py-12 px-4">
                    {items.length === 0 ? "No approved syllabi in repository." : "No matches for search."}
                  </div>
                ) : (
                  filtered.map((it) => (
                    <button
                      key={it.id}
                      onClick={() => setSelectedId(it.id)}
                      className={`w-full text-left p-3 rounded-md border text-sm transition-colors ${
                        selectedId === it.id ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-accent border-transparent hover:border-border"
                      }`}
                    >
                      <div className="font-medium truncate">
                        {it.courses?.courseCode || it.courseCode} — {it.courses?.title || it.title}
                      </div>
                      <div className={`text-xs mt-1 flex items-center gap-2 ${selectedId === it.id ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                        <Badge variant={selectedId === it.id ? "secondary" : "outline"} className="text-[10px] px-1.5 py-0">
                          {it.academicYear}
                        </Badge>
                        <span className="truncate">{it.semester || it.curriculum?.name || ""}</span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </ScrollArea>
            {selected ? (
              <div className="p-3 border-t bg-muted/20 text-xs">
                <div className="font-medium truncate">{selected.courses?.title || selected.title}</div>
                <div className="text-muted-foreground">Selected • {selected.academicYear}</div>
              </div>
            ) : null}
          </div>

          {/* Preview */}
          <div className="flex-1 min-w-0 flex flex-col border rounded-lg overflow-hidden">
            <div className="px-3 py-2 border-b bg-muted/30 flex items-center justify-between">
              <span className="text-sm font-medium flex items-center gap-2">
                <Eye className="h-4 w-4" /> Preview
              </span>
              {selected ? (
                <span className="text-xs text-muted-foreground truncate max-w-[200px]">
                  {selected.courseCode || selected.courses?.courseCode} • {selected.academicYear}
                </span>
              ) : null}
            </div>
            <ScrollArea className="flex-1 bg-muted/10">
              <div className="p-4">
                {!selected ? (
                  <div className="text-sm text-muted-foreground text-center py-16">
                    Select a syllabus to preview its contents. The preview shows the old syllabus that will be used as base for the revision.
                  </div>
                ) : previewLoading ? (
                  <div className="flex items-center justify-center py-16 gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading preview…
                  </div>
                ) : previewContents ? (
                  <pre className="text-xs whitespace-pre-wrap break-words bg-card p-3 rounded border overflow-auto max-h-[320px]">
                    {typeof previewContents === "string" ? previewContents : JSON.stringify(previewContents, null, 2).slice(0, 8000)}
                    {JSON.stringify(previewContents, null, 2).length > 8000 ? "\n… truncated" : ""}
                  </pre>
                ) : (
                  <div className="text-sm text-muted-foreground text-center py-8">No preview available. The revision will still use the stored syllabus as base.</div>
                )}
              </div>
            </ScrollArea>
            <div className="p-3 border-t space-y-3 bg-card">
              <div className="space-y-1.5">
                <Label htmlFor="revision-instruction" className="text-xs">
                  Revision instruction (optional)
                </Label>
                <Textarea
                  id="revision-instruction"
                  placeholder="e.g., Update for new academic year, add AI ethics module, align with new OBE..."
                  rows={2}
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  className="text-sm resize-none"
                />
                <p className="text-[11px] text-muted-foreground">This will be included in the Revise prompt alongside the old syllabus text.</p>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="px-6 py-4 border-t mt-2 shrink-0">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleGenerate} disabled={!selectedId || isPending} className="gap-2">
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {isPending ? "Generating revision…" : "Generate Revision"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
