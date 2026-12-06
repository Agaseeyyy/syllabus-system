"use client";

import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { ScrollArea } from "@/shared/components/ui/scroll-area";

import {
  LEGAL_EFFECTIVE_DATE,
  LEGAL_LAST_UPDATED,
  type LegalDocument,
} from "./legal-document";
import { LegalDocumentBody } from "./legal-document-body";

export function LegalDialog({
  document,
  triggerLabel,
}: {
  document: LegalDocument;
  triggerLabel: string;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="link-on-dark" size="bare">
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <p className="text-xs font-semibold tracking-widest text-primary uppercase">
            {document.kicker}
          </p>
          <DialogTitle>{document.title}</DialogTitle>
          <DialogDescription>
            Effective date: {LEGAL_EFFECTIVE_DATE}. Last updated:{" "}
            {LEGAL_LAST_UPDATED}.
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-96">
          <LegalDocumentBody document={document} />
        </ScrollArea>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Close
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
