'use client';

import { useMemo, useState } from 'react';
import { Braces, Code, Plus, Trash2 } from 'lucide-react';

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { type TemplateConfiguration, type TemplateStructure } from '../type';

type StructureConfigPanelProps = TemplateConfiguration & {
  className?: string;
};

type LockedLoopItem = Record<string, string>;
type LockedFieldsState = Record<string, string | LockedLoopItem[]>;

function createEmptyLoopItem(
  fields: TemplateStructure['loops'][number]['fields'],
) {
  return fields.reduce<LockedLoopItem>((item, field) => {
    if (field.locked) {
      item[field.name] = '';
    }

    return item;
  }, {});
}

function getLockedLoopItems(
  lockedFields: LockedFieldsState,
  loopName: string,
): LockedLoopItem[] {
  const value = lockedFields[loopName];
  return Array.isArray(value) ? value : [];
}

function SectionHeading({ title }: { title: string }) {
  return (
    <h4 className="px-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
      {title}
    </h4>
  );
}

function FieldRow({
  name,
  locked,
  systemValue,
  onLockChange,
  onValueChange,
  isLoopField = false,
  suppressInput = false,
}: {
  name: string;
  locked: boolean;
  systemValue: string;
  onLockChange: (locked: boolean) => void;
  onValueChange: (value: string) => void;
  isLoopField?: boolean;
  suppressInput?: boolean;
}) {
  return (
    <div
      className={cn(
        'p-4 transition-colors',
        locked ? 'bg-primary/5' : 'hover:bg-muted/10',
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={cn(
              'shrink-0 rounded-md p-2 transition-colors',
              locked
                ? 'bg-primary/20 text-primary'
                : 'bg-muted text-muted-foreground',
            )}
          >
            <Braces className="size-4" />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-sm font-medium leading-tight text-foreground">
              {name}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {locked ? 'System Controlled' : 'User Editable'}
            </span>
          </div>
        </div>

        <Switch
          checked={locked}
          onCheckedChange={onLockChange}
          aria-label={`Toggle lock for ${name}`}
        />
      </div>

      {locked && !suppressInput ? (
        <Field className="mt-4">
          <FieldLabel className="sr-only">System Value</FieldLabel>
          <Input
            placeholder={
              isLoopField
                ? `System path for ${name}...`
                : 'Enter system value mapping...'
            }
            value={systemValue}
            onChange={(event) => onValueChange(event.target.value)}
            className="h-9 bg-background text-sm"
          />
          <FieldDescription className="sr-only">
            System value for {name}
          </FieldDescription>
        </Field>
      ) : null}

      {locked && suppressInput ? (
        <p className="mt-4 text-xs text-muted-foreground">
          Values for this field are configured per loop item below.
        </p>
      ) : null}
    </div>
  );
}

function LoopItemEditor({
  loopName,
  item,
  itemIndex,
  lockedFields,
  onValueChange,
  onRemove,
}: {
  loopName: string;
  item: LockedLoopItem;
  itemIndex: number;
  lockedFields: TemplateStructure['loops'][number]['fields'];
  onValueChange: (
    loopName: string,
    itemIndex: number,
    fieldName: string,
    value: string,
  ) => void;
  onRemove: (loopName: string, itemIndex: number) => void;
}) {
  return (
    <div className="border-t border-border/50 px-4 py-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Item {itemIndex + 1}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onRemove(loopName, itemIndex)}
        >
          <Trash2 data-icon="inline-start" />
          Remove
        </Button>
      </div>

      <div className="flex flex-col gap-3">
        {lockedFields.map((field) => (
          <Field key={`${loopName}-${itemIndex}-${field.name}`}>
            <FieldLabel>{field.name}</FieldLabel>
            <Input
              value={item[field.name] ?? ''}
              onChange={(event) =>
                onValueChange(
                  loopName,
                  itemIndex,
                  field.name,
                  event.target.value,
                )
              }
              placeholder={`Enter value for ${field.name}...`}
              className="h-9 bg-background text-sm"
            />
          </Field>
        ))}
      </div>
    </div>
  );
}

function LoopSection({
  loop,
  lockedFields,
  onToggleLocked,
  onItemValueChange,
  onAddItem,
  onRemoveItem,
}: {
  loop: TemplateStructure['loops'][number];
  lockedFields: LockedFieldsState;
  onToggleLocked: (loopName: string, fieldName: string, locked: boolean) => void;
  onItemValueChange: (
    loopName: string,
    itemIndex: number,
    fieldName: string,
    value: string,
  ) => void;
  onAddItem: (loopName: string) => void;
  onRemoveItem: (loopName: string, itemIndex: number) => void;
}) {
  const lockedLoopFields = loop.fields.filter((field) => field.locked);
  const items = getLockedLoopItems(lockedFields, loop.name);

  return (
    <AccordionItem
      value={loop.name}
      className="overflow-hidden rounded-xl border bg-card shadow-sm"
    >
      <AccordionTrigger className="px-4 py-3 hover:bg-muted/30 hover:no-underline">
        <div className="flex items-center gap-3">
          <div className="rounded-md bg-muted p-1.5 text-muted-foreground">
            <Code className="size-4" />
          </div>
          <span className="text-sm font-semibold">{loop.name}</span>
          <Badge
            variant="secondary"
            className="h-5 bg-muted-foreground/10 px-1.5 font-mono text-[10px]"
          >
            {loop.fields.length}
          </Badge>
        </div>
      </AccordionTrigger>

      <AccordionContent className="h-auto border-t border-border/50 bg-muted/5 pb-0">
        <div className="divide-y">
          {loop.fields.map((field) => (
            <FieldRow
              key={`${loop.name}-${field.name}`}
              name={field.name}
              locked={field.locked}
              systemValue=""
              isLoopField
              suppressInput
              onLockChange={(locked) =>
                onToggleLocked(loop.name, field.name, locked)
              }
              onValueChange={() => {}}
            />
          ))}
        </div>

        {lockedLoopFields.length > 0 ? (
          <>
            {items.map((item, itemIndex) => (
              <LoopItemEditor
                key={`${loop.name}-item-${itemIndex}`}
                loopName={loop.name}
                item={item}
                itemIndex={itemIndex}
                lockedFields={lockedLoopFields}
                onValueChange={onItemValueChange}
                onRemove={onRemoveItem}
              />
            ))}

            <div className="border-t border-border/50 px-4 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onAddItem(loop.name)}
              >
                <Plus data-icon="inline-start" />
                Add Item
              </Button>
            </div>
          </>
        ) : null}
      </AccordionContent>
    </AccordionItem>
  );
}

export function StructureConfigPanel({
  structure: initialStructure,
  lockedFields: initialLockedFields,
  className,
}: StructureConfigPanelProps) {
  const [structure, setStructure] = useState<TemplateStructure>(
    initialStructure ?? { variables: [], loops: [] },
  );
  const [lockedFields, setLockedFields] = useState<LockedFieldsState>(
    (initialLockedFields as LockedFieldsState | undefined) ?? {},
  );

  const hasVariables = structure.variables.length > 0;
  const hasLoops = structure.loops.length > 0;

  const defaultOpenLoops = useMemo(
    () => structure.loops.map((loop) => loop.name),
    [structure.loops],
  );

  function toggleVariableLock(variableName: string, locked: boolean) {
    setStructure((current) => ({
      ...current,
      variables: current.variables.map((variable) =>
        variable.name === variableName ? { ...variable, locked } : variable,
      ),
    }));

    if (!locked) {
      setLockedFields((current) => {
        const next = { ...current };
        delete next[variableName];
        return next;
      });
    }
  }

  function handleFieldValueChange(variableName: string, value: string) {
    setLockedFields((current) => ({ ...current, [variableName]: value }));
  }

  function toggleLoopFieldLock(
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) {
    setStructure((current) => ({
      ...current,
      loops: current.loops.map((loop) =>
        loop.name === loopName
          ? {
              ...loop,
              fields: loop.fields.map((field) =>
                field.name === fieldName ? { ...field, locked } : field,
              ),
            }
          : loop,
      ),
    }));

    setLockedFields((current) => {
      const next = { ...current };
      const items = getLockedLoopItems(next, loopName);
      const loop = structure.loops.find((entry) => entry.name === loopName);

      if (!loop) {
        return next;
      }

      if (!locked) {
        const updatedItems = items.map((item) => {
          const nextItem = { ...item };
          delete nextItem[fieldName];
          return nextItem;
        });

        const remainingLockedFields = loop.fields.filter(
          (field) => field.name !== fieldName && field.locked,
        );

        if (remainingLockedFields.length === 0) {
          delete next[loopName];
          return next;
        }

        next[loopName] = updatedItems;
        return next;
      }

      next[loopName] =
        items.length > 0
          ? items.map((item) => ({ ...item, [fieldName]: item[fieldName] ?? '' }))
          : [createEmptyLoopItem(loop.fields.map((field) =>
              field.name === fieldName ? { ...field, locked: true } : field,
            ))];

      return next;
    });
  }

  function handleLoopItemValueChange(
    loopName: string,
    itemIndex: number,
    fieldName: string,
    value: string,
  ) {
    setLockedFields((current) => ({
      ...current,
      [loopName]: getLockedLoopItems(current, loopName).map((item, index) =>
        index === itemIndex ? { ...item, [fieldName]: value } : item,
      ),
    }));
  }

  function addLoopItem(loopName: string) {
    const loop = structure.loops.find((entry) => entry.name === loopName);
    if (!loop) {
      return;
    }

    const lockedLoopFields = loop.fields.filter((field) => field.locked);
    if (lockedLoopFields.length === 0) {
      return;
    }

    setLockedFields((current) => ({
      ...current,
      [loopName]: [
        ...getLockedLoopItems(current, loopName),
        createEmptyLoopItem(loop.fields),
      ],
    }));
  }

  function removeLoopItem(loopName: string, itemIndex: number) {
    setLockedFields((current) => {
      const items = getLockedLoopItems(current, loopName).filter(
        (_, index) => index !== itemIndex,
      );

      const next = { ...current };

      if (items.length === 0) {
        delete next[loopName];
        return next;
      }

      next[loopName] = items;
      return next;
    });
  }

  return (
    <div
      className={cn(
        'flex flex-col gap-6 overflow-y-auto px-1 pb-4 max-h-[70svh]',
        className,
      )}
    >
      <input type="hidden" name="structure" value={JSON.stringify(structure)} />
      <input
        type="hidden"
        name="lockedFields"
        value={JSON.stringify(lockedFields)}
      />

      <ScrollArea className="max-h-full">
        <div className="flex flex-col gap-6">
          {hasVariables ? (
            <div className="flex flex-col gap-3">
              <SectionHeading title="Global Variables" />
              <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
                <div className="divide-y">
                  {structure.variables.map((variable) => {
                    const value = lockedFields[variable.name];
                    return (
                      <FieldRow
                        key={variable.name}
                        name={variable.name}
                        locked={variable.locked}
                        systemValue={typeof value === 'string' ? value : ''}
                        onLockChange={(locked) =>
                          toggleVariableLock(variable.name, locked)
                        }
                        onValueChange={(val) =>
                          handleFieldValueChange(variable.name, val)
                        }
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {hasLoops ? (
            <div className="flex flex-col gap-3">
              <SectionHeading title="Repeating Sections" />
              <Accordion
                type="multiple"
                defaultValue={defaultOpenLoops}
                className="flex flex-col gap-3"
              >
                {structure.loops.map((loop) => (
                  <LoopSection
                    key={loop.name}
                    loop={loop}
                    lockedFields={lockedFields}
                    onToggleLocked={toggleLoopFieldLock}
                    onItemValueChange={handleLoopItemValueChange}
                    onAddItem={addLoopItem}
                    onRemoveItem={removeLoopItem}
                  />
                ))}
              </Accordion>
            </div>
          ) : null}

          {!hasVariables && !hasLoops ? (
            <Empty className="mx-1 rounded-xl border border-dashed bg-muted/20 py-10">
              <EmptyHeader>
                <EmptyTitle>No variables or repeating sections detected.</EmptyTitle>
                <EmptyDescription>
                  The uploaded template does not expose configurable fields yet.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : null}
        </div>
      </ScrollArea>
    </div>
  );
}
