"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { getTemplateFontAction } from "@/modules/templates/actions/get-template-font.action";

const TemplateFontContext = createContext<string | undefined>(undefined);

export function TemplateFontProvider({
  templateId,
  children,
}: {
  templateId: string;
  children: ReactNode;
}) {
  const [fontFamily, setFontFamily] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    if (!templateId) return;
    getTemplateFontAction(templateId).then((res) => {
      if (!cancelled && res.success) {
        // Fallback stack: families like "Arial Narrow" ship in the DOCX but
        // don't exist on Linux browsers, where an unresolved name falls back
        // to generic serif. The real fonts come from the docx itself, so a
        // neutral sans fallback is right for the on-screen preview.
        setFontFamily(
          res.fontFamily ? `${res.fontFamily}, Arial, sans-serif` : undefined,
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [templateId]);

  return (
    <TemplateFontContext.Provider value={fontFamily}>
      {children}
    </TemplateFontContext.Provider>
  );
}

export function useTemplateFont(): string | undefined {
  return useContext(TemplateFontContext);
}
