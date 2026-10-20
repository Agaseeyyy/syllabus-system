"use client";

import { useId, useState } from "react";
import type { Editor } from "@tiptap/core";
import { Button } from "@/shared/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/shared/components/ui/dialog";
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { applyListSpacing, getCurrentListSpacing } from "./tiptap-list-spacing";

export function ListSpacingDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const id = useId();
  const [target] = useState(() => getCurrentListSpacing(editor));
  const [marker, setMarker] = useState(() => String(Number((target?.marker ?? 0).toFixed(2))));
  const [text, setText] = useState(() => String(Number((target?.text ?? 18).toFixed(2))));
  const [error, setError] = useState("");
  const markerValue = Number(marker);
  const textValue = Number(text);
  const valid = marker.trim() !== "" && text.trim() !== "" && Number.isFinite(markerValue) && Number.isFinite(textValue) && markerValue >= -720 && markerValue <= 720 && textValue >= Math.max(0, markerValue) && textValue <= 720;

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent data-list-spacing-dialog onCloseAutoFocus={(event) => { event.preventDefault(); if (!editor.isDestroyed) editor.commands.focus(); }}>
      <DialogHeader>
        <DialogTitle>Adjust List Spacing</DialogTitle>
        <DialogDescription>Apply to the current list without changing its numbering or nesting. Positions are measured in points from the field edge, or the parent text for nested lists.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-marker`}>Marker position (pt)</FieldLabel>
          <Input id={`${id}-marker`} type="number" min={-720} max={720} step="0.25" value={marker} onChange={(event) => setMarker(event.target.value)} />
        </Field>
        <Field data-invalid={!valid || undefined}>
          <FieldLabel htmlFor={`${id}-text`}>Text position (pt)</FieldLabel>
          <Input id={`${id}-text`} type="number" min={Math.max(0, markerValue || 0)} max={720} step="0.25" value={text} aria-invalid={!valid} aria-describedby={`${id}-help`} onChange={(event) => setText(event.target.value)} />
          <FieldDescription id={`${id}-help`}>Wrapped lines align here. Text must start at or after the marker, between 0 and 720 pt.</FieldDescription>
        </Field>
      </FieldGroup>
      {error && <p role="alert">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="button" disabled={!valid || !target} onClick={() => {
          if (target && applyListSpacing(editor, target, markerValue, textValue)) onClose();
          else setError("The list changed or is read-only. Close this dialog and select the list again.");
        }}>Apply spacing</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
