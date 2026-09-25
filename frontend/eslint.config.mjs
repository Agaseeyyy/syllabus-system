import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import { plugin as shadcn } from '@shadcn/lint';
import boundaries from 'eslint-plugin-boundaries';

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    plugins: { boundaries },
    settings: {
      // Resolve `@/*` tsconfig path aliases so boundaries can classify imports.
      'import/resolver': {
        typescript: { project: './tsconfig.json' },
        node: { extensions: ['.js', '.jsx', '.ts', '.tsx', '.mjs'] },
      },
      'boundaries/include': ['src/**/*'],
      'boundaries/ignore': ['src/proxy.ts'],
      'boundaries/elements': [
        {
          partialMatch: false,
          type: 'shared',
          pattern: ['src/shared/types', 'src/shared/components', 'src/shared/hooks'],
        },
        {
          // Pure domain data: roles, header configs. No imports of project
          // code.
          partialMatch: false,
          type: 'sharedConstants',
          pattern: ['src/shared/constants'],
        },
        {
          // Pure helpers: deterministic, no side effects, no server imports.
          partialMatch: false,
          type: 'sharedUtils',
          pattern: ['src/shared/utils'],
        },
        {
          // Server-coupled code: auth guards/clients, env config.
          partialMatch: false,
          type: 'sharedLib',
          pattern: ['src/shared/lib'],
        },
        {
          partialMatch: false,
          type: 'module',
          capture: ['moduleName'],
          pattern: ['src/modules/*'],
        },
        {
          partialMatch: false,
          type: 'app',
          capture: ['_', 'fileName'],
          pattern: ['src/app', 'src/lib'],
        },
        {
          partialMatch: false,
          type: 'neverImport',
          pattern: ['src/types'],
        },
      ],
      // Only a module's own published entry points are importable from another
      // module, matching backend/eslint.config.mjs. Every other file under
      // src/modules/* stays internal, so a module can restructure it without
      // touching consumers. server-actions.ts is separate from index.ts so a
      // "use server" directive never shares a barrel with client components.
      'boundaries/files': [
        {
          pattern: ['src/modules/*/index.ts', 'src/modules/*/server-actions.ts'],
          category: 'modulePublic',
          exclusive: true,
        },
        {
          // Server-only helper entry. Deliberately not modulePublic: it
          // transitively depends on next/cache and next/headers, so only
          // "use server" action files may import it — never a client barrel.
          pattern: ['src/modules/*/server-lib.ts'],
          category: 'serverEntry',
          exclusive: true,
        },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            {
              from: { element: { type: 'shared' } },
              allow: {
                to: {
                  element: {
                    types: { anyOf: ['shared', 'sharedUtils', 'sharedLib', 'sharedConstants'] },
                  },
                },
              },
            },
            {
              from: { element: { type: 'sharedUtils' } },
              allow: {
                to: {
                  element: { types: { anyOf: ['sharedUtils', 'shared', 'sharedConstants'] } },
                },
              },
            },
            {
              from: { element: { type: 'sharedLib' } },
              allow: {
                to: {
                  element: {
                    types: { anyOf: ['sharedLib', 'sharedUtils', 'shared', 'sharedConstants'] },
                  },
                },
              },
            },
            {
              from: { element: { type: 'module' } },
              allow: {
                to: {
                  element: {
                    types: { anyOf: ['shared', 'sharedUtils', 'sharedLib', 'sharedConstants'] },
                  },
                },
              },
            },
            {
              from: { element: { types: { anyOf: ['app', 'neverImport'] } } },
              allow: {
                to: {
                  element: {
                    types: {
                      anyOf: ['shared', 'sharedUtils', 'sharedLib', 'sharedConstants', 'module'],
                    },
                  },
                },
              },
            },
            {
              from: { element: { type: 'app' } },
              allow: {
                to: {
                  element: { type: 'app', captured: { fileName: '*.css' } },
                },
              },
            },
            // The review workspace renders syllabus-owned surfaces: the
            // document renderer, the approval ActivityFeed, the instructor
            // share popover, and the requestRevision action (published from
            // modules/syllabus/server-actions). Approving itself lives in
            // modules/review/actions.
            {
              from: {
                element: { type: 'module', captured: { moduleName: 'review' } },
              },
              allow: {
                to: {
                  element: {
                    type: 'module',
                    captured: { moduleName: 'syllabus' },
                  },
                  file: { categories: 'modulePublic' },
                },
              },
            },
            // The review approve action rides the syllabus module's shared
            // workflow-transition helper. server-lib.ts is the server-only
            // publish point: it transitively depends on next/cache and
            // next/headers, so it must never be reachable from a
            // client-imported barrel.
            {
              from: {
                element: { type: 'module', captured: { moduleName: 'review' } },
              },
              allow: {
                to: {
                  element: {
                    type: 'module',
                    captured: { moduleName: 'syllabus' },
                  },
                  file: { categories: 'serverEntry' },
                },
              },
            },
            // The syllabus draft editor previews the syllabus document with its
            // source template's font and section structure, so syllabus
            // consumes the templates module's public API (TemplateFontProvider,
            // buildTemplateDocumentSections, TemplateDocumentSection). The
            // font provider is owned by templates; syllabus only imports it.
            {
              from: {
                element: { type: 'module', captured: { moduleName: 'syllabus' } },
              },
              allow: {
                to: {
                  element: {
                    type: 'module',
                    captured: { moduleName: 'templates' },
                  },
                  file: { categories: 'modulePublic' },
                },
              },
            },
            // Revising a syllabus starts from an approved repository document:
            // the dialog shows the candidate item's preview through repository's
            // own preview hook rather than re-implementing the fetch.
            {
              from: {
                element: { type: 'module', captured: { moduleName: 'syllabus' } },
              },
              allow: {
                to: {
                  element: {
                    type: 'module',
                    captured: { moduleName: 'repository' },
                  },
                  file: { categories: 'modulePublic' },
                },
              },
            },
            // The AI configuration UI is authored in the admin module; the
            // settings panel renders it for admins rather than re-implementing
            // the provider/model/base-url form and its connection test.
            {
              from: {
                element: { type: 'module', captured: { moduleName: 'settings' } },
              },
              allow: {
                to: {
                  element: {
                    type: 'module',
                    captured: { moduleName: 'admin' },
                  },
                  file: { categories: 'modulePublic' },
                },
              },
            },
          ],
        },
      ],
      'boundaries/no-unknown-dependencies': 'error',
      'boundaries/no-unknown-files': 'error',
    },
  },
  // @shadcn/lint: design-system consistency for Tailwind + shadcn usage.
  // Component and theme discovery comes from the repo-root components.json.
  // no-restyle gates as error: every contract below encodes an established
  // house pattern (2+ occurrences or a deliberate chrome family), so new code
  // cannot restyle a component outside what the design system already does.
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { shadcn },
    settings: {
      shadcn: {
        note: 'Follow the design-system rules in .agents/skills/shadcn (variants and semantic tokens over className overrides).',
      },
    },
    rules: {
      'shadcn/no-restyle': [
        'error',
        {
          // Layout (w-/h-/flex/grid/position) is always fair game. A
          // contract's own allow list replaces this one, so the fluid-*
          // type utilities live in the contracts that actually use them.
          allow: ['layout'],
          contracts: [
            // Plain size/spacing tweaks on containers without their own chrome.
            {
              pattern: '^DialogContent$|^Field$|^FieldGroup$|^FieldSet$|^PopoverContent$|^ScrollArea$|^SheetContent$|^SidebarContent$|^SidebarGroup$|^SidebarGroupContent$|^Tabs$|^ToggleGroup$',
              allow: ['layout', 'spacing'],
            },
            // Panel chrome family: bordered headers/footers and full-bleed
            // surfaces routinely get dividers, backgrounds and padding edits.
            {
              pattern: '^CardFooter$|^CardHeader$|^DialogFooter$|^DialogHeader$|^DropdownMenuTrigger$|^Empty$|^SheetHeader$|^Sidebar$|^SidebarFooter$|^SidebarHeader$|^TabsList$',
              allow: ['layout', 'color', 'shape', 'spacing'],
            },
            // Compact label/control idiom (same family as Button/Badge below).
            // fluid-* are our own responsive-type utilities from globals.css,
            // which the rule's grammar cannot classify.
            {
              pattern: '^AlertDescription$|^CardDescription$|^CardTitle$|^CommandEmpty$|^DropdownMenuItem$|^Input$|^SelectTrigger$|^TableHead$|^ToggleGroupItem$',
              allow: ['layout', 'color', 'spacing', 'typography', 'fluid-*'],
            },
            {
              pattern: '^CommandItem$|^DialogTitle$|^DropdownMenuLabel$|^SheetTitle$|^SidebarGroupLabel$|^Textarea$',
              allow: ['layout', 'spacing', 'typography'],
            },
            // Tinted icon/status surfaces: semantic color tokens on media,
            // indicators and spinner accents.
            {
              pattern: '^AlertDialogAction$|^AlertDialogMedia$|^Progress$|^SidebarTrigger$|^Spinner$|^Table$',
              allow: ['layout', 'color'],
            },
            {
              pattern: '^AlertTitle$|^FormLabel$|^Label$|^SheetDescription$',
              allow: ['layout', 'color', 'typography'],
            },
            {
              pattern: '^CommandInput$|^DialogDescription$|^FieldTitle$|^SelectItem$',
              allow: ['layout', 'typography'],
            },
            {
              pattern: '^Alert$|^SidebarMenuButton$|^TableCell$',
              allow: ['layout', 'color', 'spacing'],
            },
            // Avatar family: PersonAvatar forwards className to Avatar, so
            // the contract keys on the inner component.
            {
              pattern: '^Avatar$|^AvatarFallback$',
              allow: ['layout', 'color', 'shape', 'typography'],
            },
            {
              pattern: '^Badge$',
              allow: ['layout', 'color', 'shape', 'spacing', 'typography'],
            },
            {
              pattern: '^Separator$',
              allow: ['layout', 'color', 'shape'],
            },
            {
              pattern: '^CardContent$',
              allow: ['layout', 'color', 'shape', 'spacing', 'typography'],
            },
            {
              pattern: '^TabsTrigger$',
              allow: ['layout', 'color', 'effects', 'shape', 'spacing', 'typography'],
            },
            {
              pattern: '^TabsContent$',
              allow: ['layout', 'shape', 'spacing'],
            },
            // Compact toolbar/chip idiom: Button and Badge are deliberately
            // restyled down a step across ~900 call sites — spacing and
            // typography edits are the house style, and the size/shape/
            // effect/motion tweaks are established variants. no-raw-colors
            // and no-arbitrary-values still police the values themselves.
            {
              pattern: '^Button$',
              allow: ['layout', 'color', 'effects', 'motion', 'shape', 'spacing', 'typography'],
            },
            // DataTableCard and WizardStepCard forward className to Card.
            {
              pattern: '^Card$',
              allow: ['layout', 'color', 'effects', 'motion', 'shape', 'spacing'],
            },
            {
              pattern: '^ContextMenuItem$',
              allow: ['layout', 'effects'],
            },
            {
              pattern: '^DrawerHeader$',
              allow: ['layout', 'shape'],
            },
            {
              pattern: '^InputGroupInput$',
              allow: ['layout', 'typography', 'fluid-*'],
            },
            // Checkbox-as-card selector (program outcomes wizard): the label
            // is deliberately promoted to an interactive surface.
            {
              pattern: '^FieldLabel$',
              allow: ['layout', 'color', 'effects', 'motion', 'shape', 'spacing', 'typography'],
            },
            {
              pattern: '^DropdownMenuContent$',
              allow: ['layout', 'shape', 'typography'],
            },
            {
              pattern: '^TableRow$',
              allow: ['layout', 'color', 'motion'],
            },
          ],
        },
      ],
      'shadcn/no-raw-colors': 'warn',
      'shadcn/no-arbitrary-values': 'warn',
      'shadcn/no-inline-styles': 'warn',
      'shadcn/no-unknown-classes': 'error',
      // Off: the repo's standard `cn(base, conditional)` pattern is flagged
      // as dynamic everywhere (24 clean hits at wiring), so this rule is
      // permanent noise rather than guidance here.
      'shadcn/require-static-classes': 'off',
    },
  },
  // Component sources are CLI-managed shadcn registry output: they define
  // their own styles, use deliberate off-scale values, and must not be
  // hand-edited, so the design-system rules are unactionable noise here.
  {
    files: ['src/shared/components/ui/**'],
    rules: {
      'shadcn/no-restyle': 'off',
      'shadcn/no-raw-colors': 'off',
      'shadcn/no-arbitrary-values': 'off',
      'shadcn/no-inline-styles': 'off',
      'shadcn/no-unknown-classes': 'off',
    },
  },
  // pdf.js hooks its own class names onto rendered overlay elements; these
  // selectors are a contract with the viewer, not Tailwind utilities.
  {
    files: ['src/shared/components/pdf-viewer/**'],
    rules: {
      'shadcn/no-unknown-classes': ['error', { allow: ['comment-highlight-layer', 'comment-popover'] }],
    },
  },
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
  ]),
]);

export default eslintConfig;
