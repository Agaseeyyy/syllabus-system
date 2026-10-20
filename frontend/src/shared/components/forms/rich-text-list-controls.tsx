"use client";

import type { Editor } from "@tiptap/react";
import { useState } from "react";
import { ListSpacingDialog } from "./list-spacing-dialog";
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

type RichTextListControlsProps = {
  editor: Editor;
  disabled: boolean;
};

// Bullet + numbered list toggles, each with a style-picker dropdown.
export function RichTextListControls({ editor, disabled }: RichTextListControlsProps) {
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
          disabled={disabled}
          data-state={editor.isActive("bulletList") ? "on" : "off"}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className="size-7"
        >
          <List className="size-3.5" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="quiet"
              size="bare"
              disabled={disabled}
              className="size-4 cursor-pointer"
              aria-label="Bullet List Styles"
            >
              <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuLabel>Bullet Style</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("bulletList")) editor.chain().focus().toggleBulletList().run();
                editor.chain().focus().setBulletListStyle("disc").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-sm">•</span>
              <span>Bullet (Disc)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("bulletList")) editor.chain().focus().toggleBulletList().run();
                editor.chain().focus().setBulletListStyle("circle").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-sm">◦</span>
              <span>Hollow Circle</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("bulletList")) editor.chain().focus().toggleBulletList().run();
                editor.chain().focus().setBulletListStyle("square").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-sm">▪</span>
              <span>Solid Square</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("bulletList")) editor.chain().focus().toggleBulletList().run();
                editor.chain().focus().setBulletListStyle("dash").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-sm">–</span>
              <span>Hyphen / Dash</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("bulletList")) editor.chain().focus().toggleBulletList().run();
                editor.chain().focus().setBulletListStyle("check").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-sm">✓</span>
              <span>Checkmark</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem disabled={disabled || !editor.isActive("bulletList")} onSelect={() => setSpacingOpen(true)}>Adjust List Spacing</DropdownMenuItem>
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
          disabled={disabled}
          data-state={editor.isActive("orderedList") ? "on" : "off"}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className="size-7"
        >
          <ListOrdered className="size-3.5" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="quiet"
              size="bare"
              disabled={disabled}
              className="size-4 cursor-pointer"
              aria-label="Numbered List Styles"
            >
              <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel>Numbering & Outline Style</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("orderedList"))
                  editor.chain().focus().toggleOrderedList().run();
                editor.chain().focus().setOrderedListStyle("outline").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-xs">1.1</span>
              <span>Outline (1., 1.1, 1.1.1)</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("orderedList"))
                  editor.chain().focus().toggleOrderedList().run();
                editor.chain().focus().setOrderedListStyle("decimal").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-xs">1.</span>
              <span>Standard Decimal (1, 2, 3)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("orderedList"))
                  editor.chain().focus().toggleOrderedList().run();
                editor.chain().focus().setOrderedListStyle("alpha-lower").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-xs">a.</span>
              <span>Lower Alphabetical (a, b, c)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("orderedList"))
                  editor.chain().focus().toggleOrderedList().run();
                editor.chain().focus().setOrderedListStyle("alpha-upper").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-xs">A.</span>
              <span>Upper Alphabetical (A, B, C)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("orderedList"))
                  editor.chain().focus().toggleOrderedList().run();
                editor.chain().focus().setOrderedListStyle("roman-lower").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-xs">i.</span>
              <span>Lower Roman (i, ii, iii)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                if (!editor.isActive("orderedList"))
                  editor.chain().focus().toggleOrderedList().run();
                editor.chain().focus().setOrderedListStyle("roman-upper").run();
              }}
              className="cursor-pointer"
            >
              <span className="font-mono text-xs">I.</span>
              <span>Upper Roman (I, II, III)</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem disabled={disabled || !editor.isActive("orderedList")} onSelect={() => setSpacingOpen(true)}>Adjust List Spacing</DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {spacingOpen && <ListSpacingDialog editor={editor} onClose={() => setSpacingOpen(false)} />}
    </>
  );
}
