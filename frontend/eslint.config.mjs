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
            // The syllabus module owns the public-share toggle. The instructor
            // courses placement card's "Copy Public Link" rides syllabus's
            // published setSyllabusPublicShare action (server-actions) rather
            // than duplicating the mutation.
            {
              from: {
                element: { type: 'module', captured: { moduleName: 'courses' } },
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
  // no-restyle gates as error, generic (allow: ['layout'] only): call sites
  // must use a component's built-in variants/props or a registry component,
  // never className color/typography/spacing overrides on a shadcn component.
  // The raw-color / arbitrary-value / inline-style trio also gates as error —
  // semantic tokens and @theme scale names are the only sanctioned values,
  // so the design system cannot silently drift back to ad-hoc styling.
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
          // Layout (w-/h-/flex/grid/position) is always fair game. Every
          // other restyle must go through a component variant or prop —
          // there are no per-component contracts to bypass the rule with.
          allow: ['layout'],
        },
      ],
      'shadcn/no-raw-colors': 'error',
      'shadcn/no-arbitrary-values': 'error',
      'shadcn/no-inline-styles': 'error',
      'shadcn/no-unknown-classes': 'error',
      // Off: the repo's standard `cn(base, conditional)` pattern is flagged
      // as dynamic everywhere (24 clean hits at wiring), so this rule is
      // permanent noise rather than guidance here.
      'shadcn/require-static-classes': 'off',
    },
  },
  // The repo deliberately uses `_`-prefixed names for structurally-required
  // but intentionally-unused bindings (server-action prevState/formData slots,
  // ignored callback args). ESLint's default no-unused-vars ignores none of
  // them; this restores the standard `noUnusedParameters` convention so those
  // signals aren't reported as dead code.
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          varsIgnorePattern: '^_',
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  // ui/ is the single shadcn install target (components.json aliases.ui):
  // upstream CLI-owned component sources. The design-system rules are off here
  // because these files define the styling by definition — do not edit them
  // from call sites; consume their variants/props, or add a registry component.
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
