'use client';

import { useActionState, useState } from 'react';
import { Upload } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { FormSubmitButton } from '@/components/form-submit-button';
import { Input } from '@/components/ui/input';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { StructureConfigPanel } from './StructureConfigPanel';
import { Label } from '@/components/ui/label';
import { configureStructure, createTemplate } from '../action';
import { useActionFeedback } from '@/hooks/use-action-feedback';
import { cn } from '@/lib/utils';
import { type TemplateStructure } from '../type';

export function UploadTemplateDialog({
  children,
}: {
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);

  // Real form state
  const [file, setFile] = useState<File | null>(null);
  const [createTemplateState, createTemplateAction] = useActionState(
    createTemplate,
    undefined
  );
  const configureStructureActionWithId = configureStructure.bind(
    null,
    createTemplateState?.templateId
  );
  const [
    configureStructureState,
    configureStructureAction,
  ] = useActionState(configureStructureActionWithId, undefined);
  const [extractedStructure, setExtractedStructure] =
    useState<TemplateStructure>({ variables: [], loops: [] });

  useActionFeedback({
    state: createTemplateState,
    successMessage: 'Template uploaded successfully!',
    errorMessage: 'Failed to upload template!',
    onSuccess: () => {
      setFile(null);
      setExtractedStructure(createTemplateState?.structure);
      setStep(2);
    },
    onSettled: () => {
      setFile(null);
    },
  });

  useActionFeedback({
    state: configureStructureState,
    successMessage: 'Template configuration saved!',
    errorMessage: 'Failed to save configuration!',
    onSuccess: () => {
      setOpen(false);
      setStep(1);
    },
  });

  return (
    <Dialog open={open} onOpenChange={(value) => {
      setOpen(value);
      setStep(1);
    }}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {step === 1
              ? 'Upload New Template'
              : 'Configure Template Structure'}
          </DialogTitle>
          <DialogDescription>
            {step === 1
              ? 'Upload a .docx file and provide basic details.'
              : 'Review the extracted structure. Lock fields that should be auto-filled by the system.'}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <form action={createTemplateAction} className='flex flex-col gap-4'>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="name">Template Name</FieldLabel>
                  <Input
                    name="name"
                    defaultValue={
                      (createTemplateState?.formData?.name as string) || ''
                    }
                    placeholder="e.g. CICS Standard Syllabus"
                    aria-invalid={!!createTemplateState?.errors?.name}
                  />
                  {createTemplateState?.errors?.name && (
                    <FieldDescription className="text-destructive">
                      {createTemplateState?.errors?.name?.join(', ')}
                    </FieldDescription>
                  )}
                </Field>

                <Field>
                  <FieldLabel htmlFor="description">Description</FieldLabel>
                  <Textarea
                    name="description"
                    defaultValue={
                      (createTemplateState?.formData?.description as string) ||
                      ''
                    }
                    placeholder="Optional context for this template..."
                    className="min-h-[80px]"
                  />
                </Field>

                <Field>
                  <FieldLabel>Template File (.docx)</FieldLabel>
                  <div
                    className={cn(
                      'border-2 border-dashed border-muted-foreground/25 rounded-lg p-10 flex flex-col items-center justify-center gap-3 transition-colors hover:bg-muted/50',
                      createTemplateState?.errors?.file &&
                        'border-destructive text-destructive bg-destructive/10 hover:bg-destructive/20'
                    )}
                  >
                    <div className="rounded-full bg-primary/10 p-3 text-primary">
                      <Upload className="size-5" />
                    </div>
                    <div className="text-center">
                      <p className="text-sm font-medium text-foreground">
                        Click to upload or drag and drop
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Word Documents (.docx) only. Max 10MB.
                      </p>
                    </div>
                    {/**  file input **/}
                    <Input
                      id="file"
                      name="file"
                      type="file"
                      className="hidden"
                      accept=".docx"
                      onChange={(e) => {
                        setFile(e.target.files?.[0] ?? null);
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      asChild
                    >
                      <Label htmlFor="file" className="cursor-pointer">
                        {file ? file.name : 'Select File'}
                      </Label>
                    </Button>
                    {createTemplateState?.errors?.file && (
                      <FieldDescription className="text-destructive">
                        {createTemplateState?.errors?.file?.join(', ')}
                      </FieldDescription>
                    )}
                  </div>
                </Field>
              </FieldGroup>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <FormSubmitButton
                  idleText="Upload & Continue"
                  pendingText="Uploading..."
                />
              </DialogFooter>
          </form>
        )}

        {step === 2 && (
          <div className="grid gap-6 py-4">
            <form action={configureStructureAction} className='flex flex-col gap-4'>
              <StructureConfigPanel
                structure={extractedStructure}
                lockedFields={{}}
              />
              <DialogFooter>
                <FormSubmitButton
                  idleText="Save Configuration"
                  pendingText="Saving..."
                />
              </DialogFooter>
            </form>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
