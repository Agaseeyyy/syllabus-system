"use client";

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
} from "@/shared/components/ui/dropdown-menu";

type RunEditorCommand = (callback: (ed: Editor) => void) => void;

type WordRibbonListControlsProps = {
  editor: Editor | null;
  isDisabled: boolean;
  runEditorCommand: RunEditorCommand;
};

// Bullet + numbered list toggles, each with a style-picker dropdown.
export function WordRibbonListControls({
  editor,
  isDisabled,
  runEditorCommand,
}: WordRibbonListControlsProps) {
  return (
    <>
      {/* Bullet List with Marker Dropdown */}
      <div className="inline-flex items-center rounded-md border border-input p-0.5 bg-background">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Bullet List"
          title="Bullet List"
          disabled={isDisabled}
          data-state={editor?.isActive("bulletList") ? "on" : "off"}
          onMouseDown={(e) => {
            e.preventDefault();
            runEditorCommand((ed) => ed.chain().focus().toggleBulletList().run());
          }}
          className="size-7 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary cursor-pointer"
        >
          <List className="size-3.5" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={isDisabled}
              className="size-4 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Bullet List Styles"
            >
              <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48 text-xs">
            <DropdownMenuLabel className="text-xs">Bullet Style</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                  ed.chain().focus().setBulletListStyle("disc").run();
                });
              }}
              className="gap-2 cursor-pointer"
            >
              <span className="font-mono text-sm">•</span>
              <span>Bullet (Disc)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                  ed.chain().focus().setBulletListStyle("circle").run();
                });
              }}
              className="gap-2 cursor-pointer"
            >
              <span className="font-mono text-sm">◦</span>
              <span>Hollow Circle</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                  ed.chain().focus().setBulletListStyle("square").run();
                });
              }}
              className="gap-2 cursor-pointer"
            >
              <span className="font-mono text-sm">▪</span>
              <span>Solid Square</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                  ed.chain().focus().setBulletListStyle("dash").run();
                });
              }}
              className="gap-2 cursor-pointer"
            >
              <span className="font-mono text-sm">–</span>
              <span>Hyphen / Dash</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                  ed.chain().focus().setBulletListStyle("check").run();
                });
              }}
              className="gap-2 cursor-pointer"
            >
              <span className="font-mono text-sm">✓</span>
              <span>Checkmark</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Numbered List with Multi-level/Outline Dropdown */}
      <div className="inline-flex items-center rounded-md border border-input p-0.5 bg-background">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Numbered List"
          title="Numbered List (Outline 1., 1.1)"
          disabled={isDisabled}
          data-state={editor?.isActive("orderedList") ? "on" : "off"}
          onMouseDown={(e) => {
            e.preventDefault();
            runEditorCommand((ed) => ed.chain().focus().toggleOrderedList().run());
          }}
          className="size-7 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary cursor-pointer"
        >
          <ListOrdered className="size-3.5" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={isDisabled}
              className="size-4 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Numbered List Styles"
            >
              <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56 text-xs">
            <DropdownMenuLabel className="text-xs">Numbering & Outline Style</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                  ed.chain().focus().setOrderedListStyle("outline").run();
                });
              }}
              className="gap-2 cursor-pointer font-medium text-primary"
            >
              <span className="font-mono text-xs">1.1</span>
              <span>Outline (1., 1.1, 1.1.1)</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                  ed.chain().focus().setOrderedListStyle("decimal").run();
                });
              }}
              className="gap-2 cursor-pointer"
            >
              <span className="font-mono text-xs">1.</span>
              <span>Standard Decimal (1, 2, 3)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                  ed.chain().focus().setOrderedListStyle("alpha-lower").run();
                });
              }}
              className="gap-2 cursor-pointer"
            >
              <span className="font-mono text-xs">a.</span>
              <span>Lower Alphabetical (a, b, c)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                  ed.chain().focus().setOrderedListStyle("alpha-upper").run();
                });
              }}
              className="gap-2 cursor-pointer"
            >
              <span className="font-mono text-xs">A.</span>
              <span>Upper Alphabetical (A, B, C)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                  ed.chain().focus().setOrderedListStyle("roman-lower").run();
                });
              }}
              className="gap-2 cursor-pointer"
            >
              <span className="font-mono text-xs">i.</span>
              <span>Lower Roman (i, ii, iii)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                runEditorCommand((ed) => {
                  if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                  ed.chain().focus().setOrderedListStyle("roman-upper").run();
                });
              }}
              className="gap-2 cursor-pointer"
            >
              <span className="font-mono text-xs">I.</span>
              <span>Upper Roman (I, II, III)</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );
}
