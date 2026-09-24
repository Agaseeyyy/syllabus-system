"use client";

import React, { createContext, useContext, useState, useCallback, useMemo } from "react";
import type { Editor } from "@tiptap/react";

type ActiveEditorContextType = {
  activeEditor: Editor | null;
  activeFieldLabel: string | null;
  setActiveEditor: (editor: Editor | null, label?: string | null) => void;
};

const ActiveEditorContext = createContext<ActiveEditorContextType | null>(null);

export function ActiveEditorProvider({ children }: { children: React.ReactNode }) {
  const [activeEditor, setActiveEditorState] = useState<Editor | null>(null);
  const [activeFieldLabel, setActiveFieldLabel] = useState<string | null>(null);

  const setActiveEditor = useCallback((editor: Editor | null, label?: string | null) => {
    setActiveEditorState(editor);
    if (label !== undefined) {
      setActiveFieldLabel(label);
    }
  }, []);

  const value = useMemo(
    () => ({ activeEditor, activeFieldLabel, setActiveEditor }),
    [activeEditor, activeFieldLabel, setActiveEditor]
  );

  return (
    <ActiveEditorContext.Provider value={value}>
      {children}
    </ActiveEditorContext.Provider>
  );
}

export function useActiveEditorOptional() {
  return useContext(ActiveEditorContext);
}
