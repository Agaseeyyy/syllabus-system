'use client';

import { useRef } from 'react';
import { format } from 'date-fns';
import { Download, Settings2 } from 'lucide-react';

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/shared/components/ui/sheet';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { ButtonGroup } from '@/shared/components/ui/button-group';
import { PhantomSkeleton } from '@/shared/components/phantom-skeleton';
import {
  PdfViewer,
  type PdfViewerHandle,
} from '@/shared/components/pdf-viewer';
import { createPdfCacheKey, fetchPdfBlob } from '@/shared/utils/pdf-cache';
import { usePdfPreviewBuffer } from '@/shared/hooks/use-pdf-preview-buffer';
import { API_BASE_URL } from '@/shared/lib/api';
import { usePdfPreviewFrame } from '@/modules/templates/hooks/use-pdf-preview-frame';
import { TemplatePdfZoomControls } from '@/modules/templates/components/template-library/template-pdf-zoom-controls';

type TemplateDetailSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template?: {
    id: string;
    name: string;
    description: string | null;
    status: string;
    createdAt: string;
    updatedAt: string;
    modifiedBy: string;
  };
  onConfigureClick: () => void;
};

export function TemplateDetailSheet({
  open,
  onOpenChange,
  template,
  onConfigureClick,
}: TemplateDetailSheetProps) {
  const viewerRef = useRef<PdfViewerHandle>(null);

  const { buffer, error, loading } = usePdfPreviewBuffer({
    enabled: open && !!template,
    resetKey: template ? `${template.id}:${template.updatedAt}` : '',
    load: async () => {
      const cacheKey = await createPdfCacheKey([
        'template',
        template!.id,
        'placeholder',
        template!.updatedAt,
      ]);
      const blob = await fetchPdfBlob(cacheKey, () =>
        fetch(`/pdf/templates/${template!.id}/preview?variant=template`)
      );
      return new Uint8Array(await blob.arrayBuffer());
    },
  });

  const { fileUrl, scale } = usePdfPreviewFrame({
    buffer,
    viewerRef,
    active: open,
  });

  if (!template) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full! sm:max-w-5xl! flex flex-col h-full p-0 overflow-hidden">
        <div className="flex flex-col gap-1 px-4 pt-4 pb-2">
          <SheetHeader className="text-left">
            <SheetTitle className="text-lg leading-tight">
              {template.name}
            </SheetTitle>
          </SheetHeader>
          {template.description ? (
            <p className="text-xs text-muted-foreground line-clamp-1">
              {template.description}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2 border-b px-4 py-2 text-xs text-muted-foreground flex-wrap">
          <Badge variant="secondary" className="capitalize text-xs">
            {template.status}
          </Badge>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">
            Modified {format(new Date(template.updatedAt), 'MMM d, yyyy')}
          </span>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">
            Created {format(new Date(template.createdAt), 'MMM d, yyyy')}
          </span>
          <span className="ml-auto" />
          {fileUrl && !loading && !error ? (
            <ButtonGroup className="mr-1">
              <TemplatePdfZoomControls viewerRef={viewerRef} scale={scale} />
            </ButtonGroup>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => {
              window.open(
                `${API_BASE_URL}/v1/templates/${template.id}/download`,
                '_blank'
              );
            }}
          >
            <Download className="size-3" />
            DOCX
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={onConfigureClick}
          >
            <Settings2 className="size-3" />
            Configure
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">
          <PhantomSkeleton loading={loading} style={{ height: "100%" }}>
            {error ? (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                {error}
              </div>
            ) : fileUrl ? (
              <PdfViewer ref={viewerRef} fileUrl={fileUrl} />
            ) : (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                No preview available for this template.
              </div>
            )}
          </PhantomSkeleton>
        </div>
      </SheetContent>
    </Sheet>
  );
}
