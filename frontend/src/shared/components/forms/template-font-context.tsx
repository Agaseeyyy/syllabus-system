"use client";

import { createContext, useContext } from "react";

// Font family of the template being edited, so deeply nested editor surfaces
// don't prop-drill it. Value-only by design: whoever loads the font supplies
// it (see the templates TemplateFontProvider), keeping `shared` module-free.
export const TemplateFontContext = createContext<string | undefined>(undefined);

export function useTemplateFont(): string | undefined {
  return useContext(TemplateFontContext);
}
