"use client";

import { useState } from "react";
import { Check, Copy, FileText, HelpCircle } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";

export type UnmappedItem = {
  heading: string;
  excerpt: string;
};

export function ImportUnmappedSheet({
  open,
  onOpenChange,
  items,
  filename,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: UnmappedItem[];
  filename?: string;
}) {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex flex-col h-full sm:max-w-md p-0 gap-0">
        <SheetHeader className="text-left p-6 pb-4 border-b shrink-0 bg-background">
          <div className="flex items-center gap-2 flex-wrap">
            <SheetTitle className="text-base flex items-center gap-2">
              <FileText className="size-4 text-primary" />
              Imported Reference Notes
            </SheetTitle>
            <Badge variant="secondary" className="font-normal text-xs">
              {items.length} unmapped
            </Badge>
          </div>
          <SheetDescription className="text-xs text-muted-foreground">
            {filename ? (
              <>From <span className="font-medium text-foreground">{filename}</span>. </>
            ) : null}
            These sections from your imported file did not fit into the template structure. Copy and paste them into your syllabus as needed.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6 pt-4 space-y-3">
          {items.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              All sections from the imported document mapped to the template.
            </div>
          ) : (
            items.map((item, index) => (
              <div
                key={index}
                className="rounded-xl border border-border/70 bg-card p-3.5 shadow-2xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-foreground truncate">
                    {item.heading || "Untitled Section"}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
                    onClick={() => handleCopy(item.excerpt || item.heading, index)}
                  >
                    {copiedIndex === index ? (
                      <>
                        <Check className="size-3 text-emerald-500" />
                        <span className="text-emerald-500">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </Button>
                </div>
                {item.excerpt ? (
                  <p className="text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap max-h-48 overflow-y-auto rounded bg-muted/30 p-2 font-sans border border-border/30">
                    {item.excerpt}
                  </p>
                ) : null}
              </div>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
