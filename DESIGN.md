---
name: CSPC Syllabus System
description: Operate-mode syllabus lifecycle management for Camarines Sur Polytechnic Colleges
colors:
  primary: "oklch(0.5461 0.2152 262.8809)"
  primary-foreground: "oklch(1 0 0)"
  background: "oklch(1 0 0)"
  foreground: "oklch(0.1457 0.0043 285.857)"
  card: "oklch(0.9842 0.0034 247.8575)"
  card-foreground: "oklch(0.1457 0.0043 285.857)"
  muted: "oklch(0.9683 0.0069 247.8956)"
  muted-foreground: "oklch(0.5544 0.0407 257.4166)"
  secondary: "oklch(0.9683 0.0069 247.8956)"
  secondary-foreground: "oklch(0.2795 0.0368 260.031)"
  accent: "oklch(0.9683 0.0069 247.8956)"
  accent-foreground: "oklch(0.2077 0.0398 265.7549)"
  destructive: "oklch(0.6368 0.2078 25.3313)"
  destructive-foreground: "oklch(1 0 0)"
  border: "oklch(0.9288 0.0126 255.5078)"
  input: "oklch(0.9288 0.0126 255.5078)"
  ring: "oklch(0.5461 0.2152 262.8809)"
  chart-1: "oklch(0.5461 0.2152 262.8809)"
  chart-2: "oklch(0.6959 0.1491 162.4796)"
  chart-3: "oklch(0.7686 0.1647 70.0804)"
  chart-4: "oklch(0.5854 0.2041 277.1173)"
  chart-5: "oklch(0.6056 0.2189 292.7172)"
  sidebar: "oklch(0.9683 0.0069 247.8956)"
  sidebar-foreground: "oklch(0.2077 0.0398 265.7549)"
  sidebar-accent: "oklch(0.9288 0.0126 255.5078)"
  sidebar-accent-foreground: "oklch(0.2077 0.0398 265.7549)"
  sidebar-border: "oklch(0.9288 0.0126 255.5078)"
  sidebar-ring: "oklch(0.5461 0.2152 262.8809)"
typography:
  display:
    fontFamily: "Space Grotesk, ui-sans-serif, sans-serif"
    fontSize: "clamp(1.2rem, 0.5rem + 1vw, 1.4rem)"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Space Grotesk, ui-sans-serif, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Space Grotesk, ui-sans-serif, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: 1.375
    letterSpacing: "normal"
  body:
    fontFamily: "Space Grotesk, ui-sans-serif, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "Space Grotesk, ui-sans-serif, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "normal"
  mono:
    fontFamily: "JetBrains Mono, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "normal"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.lg}"
    padding: "10px 0.625rem"
    height: "2rem"
    typography: "{typography.label}"
  button-primary-hover:
    backgroundColor: "oklch(0.5461 0.2152 262.8809 / 0.8)"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.lg}"
    padding: "10px 0.625rem"
    height: "2rem"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "10px 0.625rem"
    height: "2rem"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "10px 0.625rem"
    height: "2rem"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.card-foreground}"
    rounded: "{rounded.xl}"
    padding: "1rem"
    typography: "{typography.body}"
  badge:
    backgroundColor: "{colors.chart-2}"
    textColor: "{colors.chart-2}"
    rounded: "9999px"
    padding: "1px 0.5rem"
    height: "1.25rem"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "0.25rem 0.625rem"
    height: "2rem"
---

# Design System: CSPC Syllabus System

## Overview

**Creative North Star: "The Decision Instrument"**

The CSPC Syllabus System is an Operate-mode instrument for a real academic institution: Camarines Sur Polytechnic Colleges (CSPC). It is built to get syllabus documents through a review pipeline — draft, pending review, re-submission, approved, finalized — with the least possible friction and the highest possible legibility. The whole system behaves like a precise instrument panel: dense but calm, information-rich without noise, where the current state of any document is readable at a glance.

The aesthetic is **calm density** — compact controls, tight spacing, a large information surface, and color used sparingly to signal meaning rather than decorate. The royal-blue primary (CSPC's institutional identity) is the anchor; everything else recedes into quiet slate neutrals. Status badges — the heartbeat of the system — carry the workflow state on a small set of chart colors: green for approved, amber for pending, primary blue for re-submission, red for escalation.

The system is shadcn-native: primitives (button, card, badge, input, sidebar) compose into domain surfaces (status badges, course cards, tables, review workspaces) rather than spawning bespoke components. Surfaces are **flat by default and lift on hover** — depth is a response to interactivity, never ambient. Motion is subtle and fast; nothing animates for its own sake.

**Key Characteristics:**
- Dense, compact controls — buttons and inputs are 2rem tall, badges 1.25rem, small labels at 12px
- Calm neutrality — near-white canvas, slate text, one authoritative blue accent
- Color-coded status as the primary information channel (green/amber/blue/red workflow states)
- Flat at rest, lift on hover; shadows are soft and state-reactive only
- Document-first: syllabus artifacts (preview, export PDF/DOCX, watermark) are first-class
- shadcn primitives composed into domain components, not a bespoke component library
- First-class dark mode — a `.dark` class on `<html>` with `color-scheme: dark` inverts the palette while the status meanings, density, and blue-accent system stay identical

## Colors

A restrained, cool-toned palette anchored by a single institutional royal blue. Neutrals carry the interface; the chart colors are reserved for status and data.

### Primary
- **Primary** (oklch(0.5461 0.2152 262.8809)): The CSPC institutional blue. The primary action on every screen — Save, Submit, Approve — plus the active state in navigation, the focused ring, and the Re-submission status. Also chart-1.

### Neutral
- **Background** (oklch(1 0 0)): The base canvas. Pure white behind muted shell areas.
- **Foreground** (oklch(0.1457 0.0043 285.857)): Near-black slate for primary text.
- **Card** (oklch(0.9842 0.0034 247.8575)): Off-white surface for cards, dialogs, popovers — set off from the white canvas by a 1px ring at ring-foreground/10.
- **Muted / Secondary / Accent** (oklch(0.9683 0.0069 247.8956)): Shared cool gray surface for the app shell background (bg-muted/40), footer strips, and ghost-hover fills.
- **Muted-foreground** (oklch(0.5544 0.0407 257.4166)): Slate gray for secondary text, placeholders, table headers.
- **Border / Input** (oklch(0.9288 0.0126 255.5078)): Light blue-gray hairlines for table rows, dividers, input strokes.
- **Sidebar** (oklch(0.9683 0.0069 247.8956)): The navigation rail shares the muted surface; active items fill with sidebar-accent.

### Destructive
- **Destructive** (oklch(0.6368 0.2078 25.3313)): Red reserved for destructive actions and escalation states (Escalated, Revision Needed).

### Chart / Status
- **Chart-2** (oklch(0.6959 0.1491 162.4796)): Green — Approved, Finalized, Active, System Online. The "good" signal.
- **Chart-3** (oklch(0.7686 0.1647 70.0804)): Amber — Pending Review, Archived. The "in motion" signal.
- **Chart-4** (oklch(0.5854 0.2041 277.1173)): Purple — data/charts only.
- **Chart-5** (oklch(0.6056 0.2189 292.7172)): Magenta — data/charts only.

### Dark Mode
Dark mode is a first-class citizen, not a dimmed afterthought. It is activated by the `.dark` class on `<html>` (strategy: `attribute="class"`, persisted by next-themes) with `color-scheme: dark`. Every token has a dark counterpart in `globals.css`; surfaces, hairlines, and text invert around a deep blue-slate base while the primary blue and the chart statuses stay in family. All named rules — the Status Heartbeat, the Rarity of Blue, the Flat-By-Default, the Eyebrow — carry over unchanged; only the base lightness values change.

- **Background** (oklch(0.2062 0.0234 254.3338)): Deep blue-slate canvas. Replaces the pure-white light background.
- **Foreground** (oklch(0.9288 0.0126 255.5078)): Near-white blue-tinted text. Replaces the near-black light foreground.
- **Card** (oklch(0.2539 0.0343 257.6706)): Raised blue-slate surface for cards, dialogs, popovers — one step lighter than the canvas, still separated by the 1px ring.
- **Popover** (oklch(0.2183 0.0272 265.1097)): Slightly deeper than card; the floating menu layer.
- **Primary** (oklch(0.5633 0.2076 259.1371)): The CSPC blue, lifted ~2% lightness over its light-mode value so it holds contrast on the dark canvas. Also chart-1.
- **Muted / Secondary / Accent** (oklch(0.2795 0.0368 260.031)): Shared dark-gray-blue surface for the app shell background, footer strips, and ghost-hover fills — the dark analog of the light muted surface.
- **Muted-foreground** (oklch(0.7107 0.0351 256.7878)): Light blue-slate for secondary text, placeholders, table headers.
- **Border / Input** (oklch(0.3116 0.0337 260.871)): Dark blue-gray hairlines for table rows, dividers, input strokes.
- **Destructive** (oklch(0.7106 0.1661 22.2162)): A slightly lighter red so it reads against dark without losing its escalation weight.
- **Sidebar** (oklch(0.2539 0.0343 257.6706)): Shares the card surface; active items fill with `sidebar-accent` `#202e42` (deep navy).
- **Chart-2 / Chart-3 / Chart-4 / Chart-5**: Identical values in both themes — the status signals (green, amber, purple, magenta) do not shift with the theme. Only chart-1 (the blue) lifts.

**The Dark Parity Rule.** Every screen must render correctly in both themes with zero layout change — dark mode only swaps token values, never structure, spacing, or density. A component that works only in light mode is out of system.

### Named Rules
**The Status Heartbeat Rule.** Status color is the primary information channel for workflow state. Approved is always green, Pending always amber, Re-submission always primary blue, Escalated/Revision always destructive red, Draft always muted. Never reassign these meanings per screen.

**The Rarity of Blue Rule.** The primary blue appears on ≤10% of any given screen — the primary action, the active nav item, the focused ring. Its rarity is what makes the decision surface legible. Prefer outline/ghost buttons for secondary actions.

## Typography

**Display Font:** Space Grotesk (fallback ui-sans-serif, sans-serif)
**Body Font:** Space Grotesk (same stack)
**Label/Mono Font:** JetBrains Mono (monospace), used for course codes, meta eyebrows, document numbers

**Character:** A single modern geometric grotesque carries the entire interface — neutral, technical, and quietly confident. Space Grotesk's sharp terminals and generous x-height keep dense dashboards legible at small sizes. JetBrains Mono slices in only where precision is the message: course codes (CS 101), uppercase micro-labels, and versioning.

### Hierarchy
- **Display** (700, clamp(1.2rem, 0.5rem + 1vw, 1.4rem), 1.1, -0.025em): Page-level identity, e.g. stat totals (text-2xl font-bold tracking-tight) and the login title.
- **Headline** (600, 1.5rem, 1.25, -0.025em): Section headers on dashboards and detail pages.
- **Title** (500, 1rem, 1.375): Card titles and list item names — medium weight, not bold, to stay calm.
- **Body** (400, 0.875rem, 1.5): Default table and card text. The workhorse size of the system.
- **Label** (500, 0.75rem): Buttons, badges, table headers, tab labels. Compact and legible at 12px.
- **Mono** (500, 0.75rem, uppercase + tracking-wider where used as eyebrow): Course codes, document numbers, uppercase section eyebrows (e.g. text-[9px] font-mono uppercase tracking-wider).

### Named Rules
**The Eyebrow Rule.** Section context labels are JetBrains Mono, uppercase, letter-spaced, and small (9–12px), in muted-foreground. It signals machine-readable metadata — never body copy.

**The Medium-Not-Bold Rule.** Emphasize card and item titles with medium (500) weight, not bold. Bold is reserved for display numerals and count stats.

## Layout

The app shell is a fixed two-rail system: a persistent collapsible sidebar (16rem expanded, 3rem icon-collapsed, 18rem mobile) on the muted surface, and a content inset on the white canvas. Content pages render inside `AppPageShell` — `bg-muted/40` padding `1rem` (mobile) → `1.5rem` (lg+), with a `gap-4` (1rem) vertical rhythm between stacked sections.

The spacing grid is 0.25rem-based (Tailwind default). Cards use internal padding of 1rem (px-4 py-4); card groups are separated by 1rem gaps. The layout container is container-query aware (`@container/main`), so dashboard cards reflow within the content column rather than the viewport.

Density is high by design: buttons and inputs are 2rem (h-8), sidebar menu items 2rem with 12px text, table headers 12px, badges 1.25rem. This is an instrument — information density is intentional, never padded for its own sake.

## Elevation & Depth

The system is **flat by default and lifts on hover**. At rest, surfaces are flat or distinguished by tone (card vs. background), not by shadow. The card surface relies on a 1px `ring-foreground/10` outline rather than a drop shadow to separate from the canvas.

Shadows exist but only as a soft, low-opacity response to state: hover lifts a row or menu item, dialogs/popovers/sheets float over the surface. The light-theme shadow family is uniformly `0 2px 10px` at black/0.05–0.25 alpha — never dramatic, always subtle. In dark mode the same shadow vocabulary applies unchanged; because surfaces are already deep, floating layers read primarily by their lighter `popover`/`card` tone and the hairline ring, with shadows adding only a faint grounding beneath them.

### Shadow Vocabulary
- **Card-Edge** (`ring: 1px solid oklch(0.1457 0.0043 285.857 / 0.1)`): Default card delineation. Not a shadow — a hairline ring.
- **Floating** (shadow-sm, `0 2px 10px 0 hsl(0 0% 0% / 0.1), 0 1px 2px -1px hsl(0 0% 0% / 0.1)`): Dialogs, popovers, dropdowns — elevated surfaces.
- **Hover-Lift** (shadow-lg/md): Row and menu-item hover feedback; sits on the same 2px/10px axis with slightly higher alpha.

### Named Rules
**The Flat-By-Default Rule.** Surfaces are flat at rest. Shadows appear only as a response to state (hover, elevation, focus). A resting surface with a visible drop shadow is out of system.

## Shapes

A gentle, consistent corner language: **8px (rounded-lg) is the default** for buttons, inputs, and interactive controls; **12px (rounded-xl)** for cards, sheets, and dialogs; **pill (9999px)** for badges and status chips. All radii derive from `--radius: 0.5rem` (radius-sm 4px, radius-md 6px, radius-lg 8px, radius-xl 12px).

Borders are 1px hairlines using the `border` token; the base layer applies `border-border` to all elements. Cards additionally get a 1px `ring-foreground/10` ring to keep their boundary crisp without a shadow. Focus is a visible 3px ring at `ring/50` plus a 1px border shift to the ring color — applied to buttons, inputs, and menu items (`focus-visible:ring-3 focus-visible:ring-ring/50`). Buttons press down 1px on active (`active:translate-y-px`).

## Components

shadcn primitives compose into domain surfaces. The tone is compact, quiet, and status-driven.

### Buttons
- **Shape:** 8px radius, 1px height scale (default 2rem / h-8), 12px label text.
- **Primary:** Institutional blue (`bg-primary text-primary-foreground`), 2rem tall, `px-2.5` (10px), hover dims to primary/80 — never darkens, never brightens.
- **Hover / Focus:** hover opacity shift (primary/80); focus-visible 3px ring at ring/50 + border-ring; active presses 1px down. `transition-all`.
- **Outline:** 1px `border-border` on the surface (white in light, deep slate in dark); hover fills with muted and darkens text to foreground.
- **Ghost:** transparent at rest, muted fill on hover — the default for toolbar and row actions.
- **Destructive:** tinted — `bg-destructive/10 text-destructive`, intensifying to /20 on hover (not a solid red button).
- **Sizes:** xs (1.5rem), sm (1.75rem, 12.8px text), default (2rem), lg (2.25rem), plus icon-only square variants at each height.

### Chips / Badges
- **Style:** Pill (9999px), 1.25rem (h-5) tall, 12px medium text, icons at 12px. Outline variant carries a 1px border.
- **Status (the heartbeat):** Tinted fills — `bg-chart-2/10 border-chart-2/30 text-chart-2` for Approved/Finalized/Active, `chart-3/10` amber for Pending Review/Archived, `primary/10` blue for Re-submission, `destructive/10` red for Escalated/Revision, muted for Draft. Each pairs a small Tabler icon (check-circle, clock, pencil, alert-circle) with the label.
- **Course codes:** Mono, 12px, tinted border, optional color accent (default secondary).

### Cards / Containers
- **Corner Style:** 12px (rounded-xl).
- **Background:** card token (off-white in light, raised blue-slate in dark) over the canvas; footer strips use `bg-muted/50` with a top hairline.
- **Shadow Strategy:** None at rest — a 1px `ring-foreground/10` outline separates card from canvas (see Elevation).
- **Border:** ring only, no visible border stroke.
- **Internal Padding:** 1rem (px-4), 1rem vertical (py-4); compact variant tightens to 0.75rem (px-3 py-3).

### Inputs / Fields
- **Style:** 1px `border-input` stroke on transparent background, 2rem tall, 8px radius, 12.5px padding.
- **Focus:** 1px border shifts to ring color + 3px `ring/50` focus ring. Text is 16px on mobile (prevents iOS zoom) dropping to 14px on md+.
- **Error:** Border and ring turn destructive (3px ring at destructive/20).
- **Disabled:** 50% opacity, cursor-not-allowed, muted fill.

### Navigation
- **Style:** Persistent left rail, 16rem expanded / 3rem icon-collapsed, muted surface. Menu buttons are 2rem tall with 14px text, 4px gap between icon and label.
- **States:** default muted-foreground-ish; hover and active fill with `sidebar-accent`; active also becomes font-medium. Group labels are 12px medium at 70% opacity, uppercase where used. Collapse is animated (200ms linear) and persisted in a cookie; `Ctrl/Cmd+B` toggles.
- **Mobile:** Becomes a sheet (18rem) from the left with a scrim.

## Do's and Don'ts

### Do:
- **Do** use green for approved/finalized states, amber for pending, primary blue for re-submission, destructive red for escalation, and muted for draft — everywhere, consistently.
- **Do** keep primary blue rare — one primary action per screen, outline/ghost elsewhere.
- **Do** keep controls compact: 2rem buttons/inputs, 1.25rem badges, 12px labels.
- **Do** use the 1px `ring-foreground/10` to separate cards from the canvas instead of shadows.
- **Do** use JetBrains Mono uppercase eyebrows for metadata labels (course codes, document numbers).
- **Do** use medium (500) weight for titles and bold (700) only for display numerals and stat counts.
- **Do** reference tokens for every color so a surface renders identically in light and dark; verify new screens in both themes.

### Don't:
- **Don't** add drop shadows to resting surfaces — elevation is a hover/state response only.
- **Don't** use the chart colors (green/amber/purple/magenta) for decoration or arbitrary accents; they are status and data colors.
- **Don't** add secondary actions as solid primary buttons.
- **Don't** set body copy below 12px, or use the mono font for prose.
- **Don't** hardcode a light-only color (e.g. `bg-white`, `text-black`, a bare hex) where a token should stand in — it will break in dark mode.
- **Don't** change a status color's meaning to compensate for the darker canvas; the chart signals are theme-invariant.
- **Don't** introduce a new component when a shadcn primitive composed with a status badge already covers the need.
