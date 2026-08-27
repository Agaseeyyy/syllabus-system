"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { toast } from "sonner";

export function ImportSyllabusDialog({ triggerLabel = "Import from File", variant = "outline", courseId: initialCourseId, curriculumId: initialCurriculumId, templateId: initialTemplateId, onSuccess }: { triggerLabel?: string; variant?: "default"|"outline"|"secondary"; courseId?: string; curriculumId?: string; templateId?: string; onSuccess?: (id:string)=>void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File|null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [courseId, setCourseId] = useState(initialCourseId || "");
  const [curriculumId, setCurriculumId] = useState(initialCurriculumId || "");
  const [templateId, setTemplateId] = useState(initialTemplateId || "");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const handleFile = (f: File | null) => {
    if (!f) { setFile(null); return; }
    const ext = f.name.toLowerCase().split(".").pop();
    if (!["pdf","docx"].includes(ext||"")) { setError("Only .pdf and .docx allowed"); return; }
    if (f.size > 15*1024*1024) { setError("File too large (max 15MB)"); return; }
    setError(""); setFile(f);
  };

  const handleImport = () => {
    if (!file) { setError("File is required"); return; }
    if (!courseId) { setError("Course is required"); return; }
    if (!curriculumId) { setError("Curriculum is required"); return; }
    if (!templateId) { setError("Template is required"); return; }
    setError("");
    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("courseId", courseId);
        fd.append("curriculumId", curriculumId);
        fd.append("templateId", templateId);
        const res = await fetch("/api/v1/syllabus/import", { method: "POST", body: fd });
        if (!res.ok) {
          const txt = await res.text().catch(()=>res.statusText);
          let msg = txt; try { const j=JSON.parse(txt); msg=j?.error||j?.message||txt; } catch {}
          throw new Error(msg||"Import failed");
        }
        const data = await res.json().catch(()=>({}));
        const newId = data?.resources?.id || data?.id || data?.syllabus?.id;
        toast.success("Syllabus imported successfully");
        setOpen(false); setFile(null);
        if (onSuccess && newId) onSuccess(newId);
        else if (newId) router.push(`/instructors/syllabi-list/${newId}`);
        else router.refresh();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : String(e));
        toast.error(e instanceof Error ? e.message : "Import failed");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant as any} className="gap-2"><FileUp className="h-4 w-4"/>{triggerLabel}</Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileUp className="h-5 w-5"/>Import Syllabus from File</DialogTitle>
          <DialogDescription>Upload a PDF or DOCX. Content will be mapped onto the template via AI and created as DRAFT.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>File (PDF/DOCX, max 15MB)</Label>
            <div onDragOver={(e)=>{e.preventDefault(); setDragOver(true);}} onDragLeave={()=>setDragOver(false)} onDrop={(e)=>{e.preventDefault(); setDragOver(false); const f=e.dataTransfer.files?.[0]; if(f) handleFile(f);}} className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${dragOver ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"} ${file ? "bg-muted/30" : ""}`} onClick={()=>document.getElementById("import-file-input")?.click()}>
              {file ? (
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{file.name} ({(file.size/1024).toFixed(1)} KB)</span>
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={(e)=>{e.stopPropagation(); setFile(null);}}><X className="h-4 w-4"/></Button>
                </div>
              ) : (
                <div className="text-sm text-muted-foreground">Drag & drop or click to select<br/><span className="text-xs">.pdf, .docx up to 15MB</span></div>
              )}
              <Input id="import-file-input" type="file" accept=".pdf,.docx" className="hidden" onChange={(e)=>handleFile(e.target.files?.[0]||null)} />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1.5"><Label>Course ID</Label><Input placeholder="courseId (required)" value={courseId} onChange={(e)=>setCourseId(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Curriculum ID</Label><Input placeholder="curriculumId (required)" value={curriculumId} onChange={(e)=>setCurriculumId(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Template ID</Label><Input placeholder="templateId (required)" value={templateId} onChange={(e)=>setTemplateId(e.target.value)} /></div>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <p className="text-xs text-muted-foreground">PDF or DOCX up to 15MB. Content will be mapped via AI onto template structure.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={()=>setOpen(false)} disabled={isPending}>Cancel</Button>
          <Button onClick={handleImport} disabled={!file || !courseId || !curriculumId || !templateId || isPending} className="gap-2">{isPending ? <Loader2 className="h-4 w-4 animate-spin"/> : <FileUp className="h-4 w-4"/>}{isPending ? "Importing..." : "Import"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
