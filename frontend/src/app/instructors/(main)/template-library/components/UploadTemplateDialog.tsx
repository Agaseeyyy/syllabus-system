"use client";

import * as React from "react";
import { Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { StructureConfigPanel } from "./StructureConfigPanel";

// Mock data to preview step 2
const mockExtractedStructure = {
  variables: [
    { name: "institutionName", locked: false },
    { name: "collegeName", locked: false },
    { name: "courseTitle", locked: false },
    { name: "instructor", locked: false },
  ],
  loops: [
    {
      name: "topics",
      fields: [
        { name: "title", locked: false },
        { name: "hours", locked: false },
      ],
    },
  ],
};

export function UploadTemplateDialog({ children }: { children?: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState<1 | 2>(1);

  // Mock form state
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);

  const handleUpload = () => {
    // Mock upload success
    setStep(2);
  };

  const handleSaveConfig = () => {
    // Mock save success
    setOpen(false);
    setTimeout(() => {
      setStep(1);
      setName("");
      setDescription("");
      setFile(null);
    }, 500);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children}
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {step === 1 ? "Upload New Template" : "Configure Template Structure"}
          </DialogTitle>
          <DialogDescription>
            {step === 1
              ? "Upload a .docx file and provide basic details."
              : "Review the extracted structure. Lock fields that should be auto-filled by the system."}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <div className="grid gap-6 py-4">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="template-name">Template Name</FieldLabel>
                <Input
                  id="template-name"
                  placeholder="e.g. CICS Standard Syllabus"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="template-desc">Description</FieldLabel>
                <Textarea
                  id="template-desc"
                  placeholder="Optional context for this template..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="min-h-[80px]"
                />
              </Field>

              <Field>
                <FieldLabel>Template File (.docx)</FieldLabel>
                <div className="border-2 border-dashed border-muted-foreground/25 rounded-lg p-10 flex flex-col items-center justify-center gap-3 transition-colors hover:bg-muted/50">
                  <div className="rounded-full bg-primary/10 p-3 text-primary">
                    <Upload className="size-5" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium text-foreground">
                      Click to upload or drag and drop
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Word Documents (.docx) only. Max 5MB.
                    </p>
                  </div>
                  {/** Mock file input **/}
                  <input
                    type="file"
                    className="hidden"
                    accept=".docx"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    id="file-upload"
                  />
                  <Button variant="outline" size="sm" asChild className="mt-2">
                    <label htmlFor="file-upload" className="cursor-pointer">
                      {file ? file.name : "Select File"}
                    </label>
                  </Button>
                </div>
              </Field>
            </FieldGroup>
            
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleUpload} disabled={!name || !file}>
                Upload & Continue
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 2 && (
          <div className="grid gap-6 py-4">
            <StructureConfigPanel structure={mockExtractedStructure} lockedFields={{}} />
            <DialogFooter>
               <Button onClick={handleSaveConfig}>
                 Save Configuration
               </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
