"use client";

import { Fragment, useState } from "react";
import { ListSpacingDialog } from "./list-spacing-dialog";
import type { Editor } from "@tiptap/react";
import { List, ListOrdered, ChevronDown } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuGroup,
} from "@/shared/components/ui/dropdown-menu";

type RunEditorCommand = (callback: (ed: Editor) => void) => void;

type WordRibbonListControlsProps = {
  editor: Editor | null;
  isDisabled: boolean;
  runEditorCommand: RunEditorCommand;
};

// The bullet markers offered in the bullet-list picker.
const BULLET_LIST_STYLES = [
  { style: "disc", token: "•", label: "Bullet (Disc)" },
  { style: "circle", token: "◦", label: "Hollow Circle" },
  { style: "square", token: "▪", label: "Solid Square" },
  { style: "dash", token: "–", label: "Hyphen / Dash" },
  { style: "check", token: "✓", label: "Checkmark" },
] as const;

// The ordered-list numbering styles offered in the numbered-list picker.
// `isDefault` marks the recommended style, which is separated from the rest.
const ORDERED_LIST_STYLES = [
  { style: "outline", token: "1.1", label: "Outline (1., 1.1, 1.1.1)", isDefault: true },
  { style: "decimal", token: "1.", label: "Standard Decimal (1, 2, 3)", isDefault: false },
  { style: "alpha-lower", token: "a.", label: "Lower Alphabetical (a, b, c)", isDefault: false },
  { style: "alpha-upper", token: "A.", label: "Upper Alphabetical (A, B, C)", isDefault: false },
  { style: "roman-lower", token: "i.", label: "Lower Roman (i, ii, iii)", isDefault: false },
  { style: "roman-upper", token: "I.", label: "Upper Roman (I, II, III)", isDefault: false },
] as const;

// Bullet + numbered list toggles, each with a style-picker dropdown.
export function WordRibbonListControls({
  editor,
  isDisabled,
  runEditorCommand,
}: WordRibbonListControlsProps) {
  const [spacingOpen, setSpacingOpen] = useState(false);
  return (
    <>
      {/* Bullet List with Marker Dropdown */}
      <div className="inline-flex items-center rounded-md border border-input p-0.5 bg-background">
        <Button
          type="button"
          variant="toggle"
          size="icon-xs"
          aria-label="Bullet List"
          title="Bullet List"
          disabled={isDisabled}
          data-state={editor?.isActive("bulletList") ? "on" : "off"}
          onMouseDown={(e) => {
            e.preventDefault();
            runEditorCommand((ed) => ed.chain().focus().toggleBulletList().run());
          }}
          className="size-7 cursor-pointer"
        >
          <List className="size-3.5" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="quiet"
              size="bare"
              disabled={isDisabled}
              className="size-4 cursor-pointer"
              aria-label="Bullet List Styles"
            >
              <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuLabel>Bullet Style</DropdownMenuLabel>
            {BULLET_LIST_STYLES.map(({ style, token, label }) => (
              <DropdownMenuItem
                key={style}
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                    ed.chain().focus().setBulletListStyle(style).run();
                  });
                }}
                className="cursor-pointer"
              >
                <span className="font-mono text-sm">{token}</span>
                <span>{label}</span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem disabled={isDisabled || !editor?.isActive("bulletList")} onSelect={() => setSpacingOpen(true)}>Adjust List Spacing</DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Numbered List with Multi-level/Outline Dropdown */}
      <div className="inline-flex items-center rounded-md border border-input p-0.5 bg-background">
        <Button
          type="button"
          variant="toggle"
          size="icon-xs"
          aria-label="Numbered List"
          title="Numbered List (Outline 1., 1.1)"
          disabled={isDisabled}
          data-state={editor?.isActive("orderedList") ? "on" : "off"}
          onMouseDown={(e) => {
            e.preventDefault();
            runEditorCommand((ed) => ed.chain().focus().toggleOrderedList().run());
          }}
          className="size-7 cursor-pointer"
        >
          <ListOrdered className="size-3.5" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="quiet"
              size="bare"
              disabled={isDisabled}
              className="size-4 cursor-pointer"
              aria-label="Numbered List Styles"
            >
              <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel>Numbering & Outline Style</DropdownMenuLabel>
            {ORDERED_LIST_STYLES.map(({ style, token, label, isDefault }) => (
              <Fragment key={style}>
                <DropdownMenuItem
                  onClick={() => {
                    runEditorCommand((ed) => {
                      if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                      ed.chain().focus().setOrderedListStyle(style).run();
                    });
                  }}
                  className="cursor-pointer"
                >
                  <span className="font-mono text-xs">{token}</span>
                  <span className={isDefault ? "font-medium text-primary" : undefined}>{label}</span>
                </DropdownMenuItem>
                {isDefault && <DropdownMenuSeparator />}
              </Fragment>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem disabled={isDisabled || !editor?.isActive("orderedList")} onSelect={() => setSpacingOpen(true)}>Adjust List Spacing</DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {spacingOpen && editor && <ListSpacingDialog editor={editor} onClose={() => setSpacingOpen(false)} />}
    </>
  );
}
