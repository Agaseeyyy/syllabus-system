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
        setFontFamily(res.fontFamily ?? undefined);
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
