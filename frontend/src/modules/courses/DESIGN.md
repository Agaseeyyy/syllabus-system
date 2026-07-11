# Design System: Curriculum Course Mapping UI

## 1. Visual Theme & Atmosphere
A clean, space-efficient tabular layout that handles multi-entity associations (courses mapped to curricula) without layout clutter. Visual variance is locked for structural alignment, density is set to High (Density: 8) to optimize scanability, and transitions use soft spring easing to animate collapsible sections.

## 2. Color Palette & Roles
- **Canvas White** (#18181B) — Base card surface (matching project dark mode theme base)
- **Border tint** (rgba(255,255,255,0.08)) — Divider lines
- **Highlight Accent** (#6366F1) — Focus states and action highlights

## 3. Typography Rules
- **Monospace display** (`JetBrains Mono`) for course codes (`text-xs bg-primary/5 text-primary border px-2 py-0.5 rounded`).
- **Compact sentence-case labels** above each grid column to preserve layout height.

## 4. Component Stylings
* **Inline Grid Rows**: Replace boxed forms with dynamic layout grids (`grid grid-cols-12 gap-3 items-start`).
* **Collapsible Details Drawer**: Keep prerequisites inputs and description textareas closed by default. Reveal via a micro-text toggle "+ Add Details".
* **Trash Action**: Icon button aligned to the right edge of each compact row.

## 5. Layout Principles
- Use vertical scroll areas for multi-item arrays with custom scrollbars.
- Restrict dialog size to `sm:max-w-3xl` for high-density tabular mapping forms.
