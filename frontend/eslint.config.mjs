import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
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
            // Review workspace composes the syllabus module's review UI:
            // the requestRevision server action and getComments data fetcher,
            // the SyllabusDocumentRenderer, and the ActivityFeed. Approve
            // action itself lives in modules/review/actions.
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
                },
              },
            },
            // The templates structure editor previews template documents with
            // their source fonts via the syllabus editor's TemplateFontProvider.
            {
              from: {
                element: { type: 'module', captured: { moduleName: 'templates' } },
              },
              allow: {
                to: {
                  element: {
                    type: 'module',
                    captured: { moduleName: 'syllabus' },
                  },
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
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
  ]),
]);

export default eslintConfig;
