"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { AnnotationDimensionConfig } from "@syllabus-system/shared";

// Program-configured highlight dimensions for the syllabus being viewed, so
// editor surfaces and read-only renderings can colour marks from the
// dimension record without prop-drilling. Value-only by design (see
// template-font-context): whoever loads the settings supplies the value.
export const AnnotationDimensionsContext = createContext<AnnotationDimensionConfig[] | undefined>(undefined);

export function AnnotationDimensionsProvider({
  dimensions,
  children,
}: {
  dimensions?: AnnotationDimensionConfig[];
  children: ReactNode;
}) {
  return <AnnotationDimensionsContext.Provider value={dimensions}>{children}</AnnotationDimensionsContext.Provider>;
}

export function useAnnotationDimensions(): AnnotationDimensionConfig[] | undefined {
  return useContext(AnnotationDimensionsContext);
}
