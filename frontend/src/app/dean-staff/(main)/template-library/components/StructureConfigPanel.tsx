"use client";

import { useState } from "react";

import { Accordion } from "@/components/ui/accordion";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { type TemplateConfiguration, type TemplateStructure } from "../type";
import {
  createEmptyLoopItem,
  FieldRow,
  getLockedLoopItems,
  type LockedFieldsState,
  LoopSection,
  SectionHeading,
} from "./StructureConfigPanel.parts";
import { toHeaderCase } from "js-convert-case";

type StructureConfigPanelProps = TemplateConfiguration & {
  className?: string;
};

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

  function findLoop(loopName: string) {
    return structure.loops.find((loop) => loop.name === loopName);
  }

  function getLockedLoopFields(loopName: string) {
    return findLoop(loopName)?.fields.filter((field) => field.locked) ?? [];
  }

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
    const loop = findLoop(loopName);
    if (!loop) {
      return;
    }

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

      if (!locked) {
        const remainingLockedFields = loop.fields.filter(
          (field) => field.name !== fieldName && field.locked,
        );

        if (remainingLockedFields.length === 0) {
          delete next[loopName];
          return next;
        }

        next[loopName] = items.map((item) => {
          const nextItem = { ...item };
          delete nextItem[fieldName];
          return nextItem;
        });
        return next;
      }

      next[loopName] =
        items.length > 0
          ? items.map((item) => ({
              ...item,
              [fieldName]: item[fieldName] ?? "",
            }))
          : [
              createEmptyLoopItem(
                loop.fields.map((field) =>
                  field.name === fieldName ? { ...field, locked: true } : field,
                ),
              ),
            ];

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
    const loop = findLoop(loopName);
    if (!loop) {
      return;
    }

    const lockedLoopFields = getLockedLoopFields(loopName);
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
        "flex min-h-0 flex-1 flex-col gap-6 pb-4 max-h-[70svh]",
        className,
      )}
    >
      <input type="hidden" name="structure" value={JSON.stringify(structure)} />
      <input
        type="hidden"
        name="lockedFields"
        value={JSON.stringify(lockedFields)}
      />

      <ScrollArea className="min-h-0 flex-1 px-3 -mx-3">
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
                        name={toHeaderCase(variable.name)}
                        locked={variable.locked}
                        systemValue={typeof value === "string" ? value : ""}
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
                defaultValue={structure.loops.map((loop) => loop.name)}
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
                <EmptyTitle>
                  No variables or repeating sections detected.
                </EmptyTitle>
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
