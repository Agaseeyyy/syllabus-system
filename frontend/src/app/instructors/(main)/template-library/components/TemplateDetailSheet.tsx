'use client';

import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Settings2 } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { getStructureAndLockedFields, getTemplateById } from '../action';
import { TemplateStructure } from '../type';

// Reusing the type from TemplateDataTable for the mock type
type TemplateDetailSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: {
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
  const [loading, setLoading] = useState(false);
  const [structure, setStructure] = useState<TemplateStructure>({
    variables: [],
    loops: [],
  });
  if (!template) return null;

  useEffect(() => {
    async function loadTemplate() {
      setLoading(true);
      try {
        const result = await getStructureAndLockedFields(template.id);

        if (result.success) setStructure(result.structure);
      } finally {
        setLoading(false);
      }
    }

    loadTemplate();
  }, [template?.id, open]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md overflow-y-auto w-full p-0 flex flex-col">
        <div className="p-6 pb-4">
          <SheetHeader className="text-left space-y-2">
            <div className="flex items-start justify-between gap-4">
              <SheetTitle className="text-xl">{template.name}</SheetTitle>
            </div>
            <SheetDescription>
              {template.description || 'No description provided.'}
            </SheetDescription>
          </SheetHeader>
        </div>

        <Separator />

        <div className="p-6 flex flex-col gap-6 flex-1">
          {/* Metadata Section */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Status
              </p>
              <Badge variant="secondary" className="capitalize">
                {template.status}
              </Badge>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Last Modified
              </p>
              <p className="text-sm">
                {format(new Date(template.updatedAt), 'MMM d, yyyy')}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Created
              </p>
              <p className="text-sm">
                {format(new Date(template.createdAt), 'MMM d, yyyy')}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Modified By
              </p>
              <p className="text-sm">{template.modifiedBy || 'Unknown'}</p>
            </div>
          </div>

          <Separator />

          {/* Structure Summary Section */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="text-sm font-semibold">Template Structure</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Extracted variables and configuration
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={onConfigureClick}
                className="gap-2"
              >
                <Settings2 className="size-3.5" />
                Configure
              </Button>
            </div>

            {loading ? (
              <div>Loading configuration...</div>
            ) : structure ? (
              <div className="bg-muted/30 border rounded-md p-4 space-y-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">
                    Variables
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {structure.variables.map((v) => (
                      <Badge
                        key={v.name}
                        variant={v.locked ? 'default' : 'secondary'}
                        className="font-mono text-[11px] font-normal"
                      >
                        {v.name}{' '}
                        {v.locked && (
                          <span className="opacity-50 ml-1">(locked)</span>
                        )}
                      </Badge>
                    ))}
                  </div>
                </div>

                {structure.loops.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">
                      Loops
                    </p>
                    <div className="space-y-2">
                      {structure.loops.map((loop) => (
                        <div key={loop.name} className="flex gap-2">
                          <Badge
                            variant="secondary"
                            className="font-mono text-[11px] font-normal border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                          >
                            #{loop.name}
                          </Badge>
                          <div className="flex flex-wrap gap-1.5 items-center">
                            {loop.fields.map((f) => (
                              <span
                                key={f.name}
                                className="text-xs font-mono text-muted-foreground bg-background border px-1.5 py-0.5 rounded"
                              >
                                {f.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
