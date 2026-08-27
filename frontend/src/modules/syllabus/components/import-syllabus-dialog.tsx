"use client";
import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { toast } from "sonner";

type TemplateOpt = { id:string; name:string; updatedAt:string; createdAt:string };

export function ImportSyllabusDialog({ triggerLabel = "Import from File", variant = "outline", courseId: initialCourseId, curriculumId: initialCurriculumId, templateId: initialTemplateId, onSuccess }: { triggerLabel?: string; variant?: "default"|"outline"|"secondary"; courseId?: string; curriculumId?: string; templateId?: string; onSuccess?: (id:string)=>void }) {
  const router=useRouter();
  const [open,setOpen]=useState(false);
  const [file,setFile]=useState<File|null>(null);
  const [templateId,setTemplateId]=useState(initialTemplateId||"");
  const [templates,setTemplates]=useState<TemplateOpt[]>([]);
  const [previewId,setPreviewId]=useState<string|null>(null);
  const [previewCount,setPreviewCount]=useState<string>("");
  const [courseId,setCourseId]=useState(initialCourseId||"");
  const [curriculumId,setCurriculumId]=useState(initialCurriculumId||"");
  const [courses,setCourses]=useState<any[]>([]);
  const [curriculums,setCurriculums]=useState<any[]>([]);
  const [error,setError]=useState("");
  const [isPending,startTransition]=useTransition();

  useEffect(()=>{ if(!open) return; fetch("/api/v1/templates",{cache:"no-store"}).then(r=>r.json()).then(d=>{ const list=d?.resources||d?.data||d||[]; const sorted=[...list].sort((a:any,b:any)=> new Date(b.updatedAt||b.createdAt).getTime() - new Date(a.updatedAt||a.createdAt).getTime()); setTemplates(sorted); if(!templateId && sorted[0]) setTemplateId(sorted[0].id); }).catch(()=>{}); if(!initialCourseId) fetch("/api/v1/courses",{cache:"no-store"}).then(r=>r.json()).then(d=>{ const list=d?.resources||d?.data||d||[]; const sorted=[...list].sort((a:any,b:any)=> new Date(b.updatedAt||b.createdAt).getTime() - new Date(a.updatedAt||a.createdAt).getTime()); setCourses(sorted.slice(0,50)); }).catch(()=>{}); if(!initialCurriculumId) fetch("/api/v1/curriculums",{cache:"no-store"}).then(r=>r.json()).then(d=>{ const list=d?.resources||d?.data||d||[]; const sorted=[...list].sort((a:any,b:any)=> new Date(b.updatedAt||b.createdAt).getTime() - new Date(a.updatedAt||a.createdAt).getTime()); setCurriculums(sorted.slice(0,50)); }).catch(()=>{}); },[open]);

  const handleFile=(f:File|null)=>{ if(!f){setFile(null);return;} const ext=f.name.toLowerCase().split(".").pop(); if(!["pdf","docx"].includes(ext||"")){setError("Only .pdf and .docx allowed");return;} if(f.size>15*1024*1024){setError("File too large (max 15MB)");return;} setError(""); setFile(f); setPreviewId(null); setPreviewCount(""); };

  const handleImport=()=>{ if(!file){setError("File required");return;} if(!templateId){setError("Select a template (latest first)");return;} const cid=courseId||initialCourseId||""; const cur=curriculumId||initialCurriculumId||""; if(!cid||!cur){ setError("Course/curriculum context required - open from a course page"); return; } setError(""); startTransition(async()=>{ try{ const fd=new FormData(); fd.append("file",file); fd.append("courseId",cid); fd.append("curriculumId",cur); fd.append("templateId",templateId); const res=await fetch("/api/v1/syllabus/import",{method:"POST", body:fd}); if(!res.ok){ const txt=await res.text().catch(()=>res.statusText); let m=txt; try{const j=JSON.parse(txt); m=j?.error||j?.message||txt;}catch{} throw new Error(m);} const data=await res.json().catch(()=>({})); const nid=data?.resources?.id||data?.id; const cnt=data?.resources?.contents? Object.keys(data.resources.contents).length : 0; setPreviewCount(cnt? `${cnt} fields mapped` : "Parsed successfully"); setPreviewId(nid||null); toast.success("Syllabus imported - preview below"); }catch(e:any){ setError(e?.message||"Import failed"); toast.error(e?.message||"Import failed"); } }); };

  return (
    <Dialog open={open} onOpenChange={(v)=>{ setOpen(v); if(!v){ setPreviewId(null); setPreviewCount(""); } }}>
      <DialogTrigger asChild><Button variant={variant as any} className="gap-2"><FileUp className="h-4 w-4"/>{triggerLabel}</Button></DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><FileUp className="h-5 w-5"/>Import Syllabus from File</DialogTitle><DialogDescription>Upload a PDF or DOCX. Fields are auto-detected via AI and mapped onto the selected template (latest first). Temporary file only.</DialogDescription></DialogHeader>
        {!previewId ? (
          <div className="space-y-4 py-2">
            {!initialCourseId && courses.length>0 && <div className="space-y-2"><Label>Course (latest first)</Label><Select value={courseId} onValueChange={setCourseId}><SelectTrigger><SelectValue placeholder="Select course"/></SelectTrigger><SelectContent>{courses.map((cc:any)=><SelectItem key={cc.id} value={cc.id}>{cc.courseCode? `${cc.courseCode} - ${cc.title}`: cc.title||cc.name}</SelectItem>)}</SelectContent></Select></div>}
            {!initialCurriculumId && curriculums.length>0 && <div className="space-y-2"><Label>Curriculum (latest first)</Label><Select value={curriculumId} onValueChange={setCurriculumId}><SelectTrigger><SelectValue placeholder="Select curriculum"/></SelectTrigger><SelectContent>{curriculums.map((cc:any)=><SelectItem key={cc.id} value={cc.id}>{cc.name}</SelectItem>)}</SelectContent></Select></div>}
            <div className="space-y-2"><Label>Template (latest first)</Label><Select value={templateId} onValueChange={setTemplateId}><SelectTrigger><SelectValue placeholder="Select template"/></SelectTrigger><SelectContent>{templates.map(t=><SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label>File (PDF/DOCX, max 15MB)</Label><div className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault(); const f=e.dataTransfer.files?.[0]||null; handleFile(f);}}><input type="file" accept=".pdf,.docx" onChange={e=>handleFile(e.target.files?.[0]||null)} className="mx-auto block"/><p className="mt-2 truncate">{file?.name||"No file selected"}</p></div></div>
            {error&&<p className="text-sm text-destructive">{error}</p>}
            <Button onClick={handleImport} disabled={isPending||!file||!templateId} className="w-full">{isPending?<><Loader2 className="h-4 w-4 animate-spin"/>Importing...</>:"Import & Create Draft"}</Button>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            <div className="rounded-md bg-muted p-3 text-sm"><p className="font-medium">Import successful</p><p className="text-muted-foreground">{previewCount}</p><p className="text-xs mt-1">File was scanned temporarily and deleted after mapping. Draft created as DRAFT.</p></div>
            <div className="rounded-md border p-3 text-xs text-muted-foreground">Preview: open the draft to review and edit all mapped sections. Template fields show actual content, not placeholders.</div>
            <div className="flex gap-2"><Button onClick={()=>{ if(previewId){ if(onSuccess) onSuccess(previewId); else router.push(`/instructors/syllabi-list/${previewId}`);} }} className="flex-1">Open Draft</Button><Button variant="outline" onClick={()=>{ setPreviewId(null); setFile(null); }}>Import Another</Button></div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
