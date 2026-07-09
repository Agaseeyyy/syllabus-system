"use client";

import { useState } from "react";

import type {
  LockedFieldsState,
  LockedLoopItem,
} from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import {
  createEmptyLoopItem,
  getLockedLoopItems,
} from "@/modules/templates/utils/structure-config-helpers";

export type StructureConfigPanelHandlers = {
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  loopPages: Record<string, number>;
  setLoopPage: (loopName: string, page: number) => void;
  toggleVariableLock: (variableName: string, locked: boolean) => void;
  handleFieldValueChange: (variableName: string, value: string) => void;
  toggleLoopFieldLock: (
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) => void;
  handleLoopItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  addLoopItem: (loopName: string) => void;
  addLoopChild: (loopName: string, itemPath: number[]) => void;
  removeLoopItem: (loopName: string, itemPath: number[]) => void;
};

export function useStructureConfigPanel({
  initialStructure,
  initialLockedFields,
  initialDefaultFields,
}: {
  initialStructure: TemplateStructure | undefined;
  initialLockedFields: LockedFieldsState | undefined;
  initialDefaultFields: LockedFieldsState | undefined;
}): StructureConfigPanelHandlers {
  const [structure, setStructure] = useState<TemplateStructure>(
    initialStructure ?? { variables: [], loops: [] },
  );
  const [lockedFields, setLockedFields] = useState<LockedFieldsState>(
    (initialLockedFields as LockedFieldsState | undefined) ?? {},
  );
  const [defaultFields] = useState<LockedFieldsState>(
    initialDefaultFields ?? {},
  );

  const [activeTab, setActiveTab] = useState<string>("variables");
  const [loopPages, setLoopPages] = useState<Record<string, number>>({});

  function setLoopPage(loopName: string, page: number) {
    setLoopPages((current) => ({ ...current, [loopName]: page }));
  }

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
        variable.name === variableName ? { ...variable, locked, richText: true } : variable,
      ),
    }));

    if (!locked) {
      setLockedFields((current) => {
        const next = { ...current };
        delete next[variableName];
        return next;
      });
      return;
    }

    setLockedFields((current) => {
      if (current[variableName] !== undefined) return current;
      const value = defaultFields[variableName];
      if (typeof value !== "string") return current;
      return { ...current, [variableName]: value };
    });
  }

  function handleFieldValueChange(variableName: string, value: string) {
    setLockedFields((current) => ({ ...current, [variableName]: value }));
  }

  function updateLoopItemsAtPath(
    items: LockedLoopItem[],
    itemPath: number[],
    updater: (item: LockedLoopItem) => LockedLoopItem,
  ): LockedLoopItem[] {
    const [currentIndex, ...rest] = itemPath;

    return items.map((item, index) => {
      if (index !== currentIndex) return item;
      if (rest.length === 0) return updater(item);

      const children = Array.isArray(item.children) ? item.children : [];
      return {
        ...item,
        children: updateLoopItemsAtPath(children, rest, updater),
      };
    });
  }

  function appendLoopChildAtPath(
    items: LockedLoopItem[],
    itemPath: number[],
    child: LockedLoopItem,
  ): LockedLoopItem[] {
    const [currentIndex, ...rest] = itemPath;

    return items.map((item, index) => {
      if (index !== currentIndex) return item;

      if (rest.length === 0) {
        const children = Array.isArray(item.children) ? item.children : [];
        return {
          ...item,
          children: [...children, child],
        };
      }

      const children = Array.isArray(item.children) ? item.children : [];
      return {
        ...item,
        children: appendLoopChildAtPath(children, rest, child),
      };
    });
  }

  function removeLoopItemAtPath(
    items: LockedLoopItem[],
    itemPath: number[],
  ): LockedLoopItem[] {
    const [currentIndex, ...rest] = itemPath;

    if (rest.length === 0) {
      return items.filter((_, index) => index !== currentIndex);
    }

    return items.map((item, index) => {
      if (index !== currentIndex) return item;

      const children = Array.isArray(item.children) ? item.children : [];
      const nextChildren = removeLoopItemAtPath(children, rest);

      if (nextChildren.length === 0) {
        const nextItem = { ...item };
        delete nextItem.children;
        return nextItem;
      }

      return {
        ...item,
        children: nextChildren,
      };
    });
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
                field.name === fieldName ? { ...field, locked, richText: true } : field,
              ),
            }
          : loop,
      ),
    }));

    setLockedFields((current) => {
      const next = { ...current };
      const items = getLockedLoopItems(next, loopName);
      const defaultItems = getLockedLoopItems(defaultFields, loopName);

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
          ? items.map((item, index) => ({
              ...item,
              [fieldName]:
                item[fieldName] ?? defaultItems[index]?.[fieldName] ?? "",
            }))
          : defaultItems.length > 0
            ? defaultItems.map((item) => ({
                ...item,
                [fieldName]: item[fieldName] ?? "",
              }))
          : [
              createEmptyLoopItem(
                loop.fields.map((field) =>
                  field.name === fieldName ? { ...field, locked: true, richText: true } : field,
                ),
              ),
            ];

      return next;
    });
  }

  function handleLoopItemValueChange(
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) {
    setLockedFields((current) => ({
      ...current,
      [loopName]: updateLoopItemsAtPath(
        getLockedLoopItems(current, loopName),
        itemPath,
        (item) => ({ ...item, [fieldName]: value }),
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
        createEmptyLoopItem(loop.fields.map(f => ({ ...f, richText: true }))),
      ],
    }));
  }

  function addLoopChild(loopName: string, itemPath: number[]) {
    const loop = findLoop(loopName);
    if (!loop) {
      return;
    }

    setLockedFields((current) => {
      const items = getLockedLoopItems(current, loopName);
      const next = { ...current };
      next[loopName] = appendLoopChildAtPath(
        items,
        itemPath,
        createEmptyLoopItem(loop.fields.map(f => ({ ...f, richText: true }))),
      );
      return next;
    });
  }

  function removeLoopItem(loopName: string, itemPath: number[]) {
    setLockedFields((current) => {
      const items = getLockedLoopItems(current, loopName);
      const nextItems = removeLoopItemAtPath(items, itemPath);

      const next = { ...current };

      if (nextItems.length === 0) {
        delete next[loopName];
        return next;
      }

      next[loopName] = nextItems;
      return next;
    });
  }

  return {
    structure,
    lockedFields,
    defaultFields,
    activeTab,
    setActiveTab,
    loopPages,
    setLoopPage,
    toggleVariableLock,
    handleFieldValueChange,
    toggleLoopFieldLock,
    handleLoopItemValueChange,
    addLoopItem,
    addLoopChild,
    removeLoopItem,
  };
}
