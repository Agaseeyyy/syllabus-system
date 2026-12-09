import { defineConfig, globalIgnores } from "eslint/config";
import js from "@eslint/js";
import globals from "globals";
import json from "@eslint/json";
import boundaries from "eslint-plugin-boundaries";

export default defineConfig([
  { files: ["**/*.{js,mjs,cjs}"], plugins: { js }, extends: ["js/recommended"], languageOptions: { globals: globals.node } },
  { files: ["**/*.js"], languageOptions: { sourceType: "commonjs" } },
  {
    files: ["**/*.js"],
    rules: {
      // Express error middleware must keep the 4-arg signature; `_`-prefixed
      // args and empty catches are intentional.
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  { files: ["**/*.json"], plugins: { json }, language: "json/json", extends: ["json/recommended"] },
  {
    // ONLYOFFICE Document Builder sandbox programs (templates/builder/scripts).
    // They run inside the documentbuilder CLI, not Node: the payload arrives as
    // the global Argument and document work goes through builderJS/Api. The
    // `builder` global is the CLI's line parser, not a JS object (measured:
    // typeof builder === undefined at runtime), so referencing it is a bug.
    files: ["src/modules/templates/builder/scripts/*.script.js"],
    languageOptions: {
      sourceType: "script",
      globals: {
        Argument: "readonly",
        builderJS: "readonly",
        Api: "readonly",
        GlobalVariable: "writable",
        console: "readonly",
      },
    },
    rules: {
      'no-restricted-globals': ['error', {
        name: 'builder',
        message: 'builder is a CLI-parsed line prefix, not a JS object in static scripts. Use builderJS.',
      }],
    },
  },
  { files: ["**/*.jsonc"], plugins: { json }, language: "json/jsonc", extends: ["json/recommended"] },
  {
    plugins: { boundaries },
    settings: {
      // Node resolver for CommonJS `require()` — backend uses no path aliases.
      'import/resolver': {
        node: { extensions: ['.js', '.mjs', '.json'] },
      },
      'boundaries/include': ['src/**/*'],
      // Prisma-generated client is checked into src via `prisma generate` but
      // gitignored; the plugin can't resolve its files in a fresh clone.
      'boundaries/ignore': ['src/shared/lib/db/generated/**'],
      'boundaries/elements': [
        {
          // Pure helpers: deterministic, no side effects, no server imports.
          partialMatch: false,
          type: 'sharedUtils',
          pattern: ['src/shared/utils'],
        },
        {
          // Pure domain data: roles, MIME types, route paths. No imports.
          partialMatch: false,
          type: 'sharedConstants',
          pattern: ['src/shared/constants'],
        },
        {
          // Server-coupled code: db/auth/upload instances and impure
          // conversion helpers.
          partialMatch: false,
          type: 'sharedLib',
          pattern: ['src/shared/lib'],
        },
        {
          // Express glue: auth/requireRole/error handlers and upload wrapper.
          // Own layer because it consumes lib instances but is not itself a
          // config/instance concern.
          partialMatch: false,
          type: 'sharedMiddlewares',
          pattern: ['src/shared/middlewares'],
        },
        {
          // One cohesive application capability per folder. The module may
          // be consumed by other modules ONLY through its index.js barrel
          // (file category "modulePublic", defined in boundaries/files).
          partialMatch: false,
          type: 'module',
          capture: ['moduleName'],
          pattern: ['src/modules/*'],
        },
        {
          // Route composition layer: mounts every module's router.
          partialMatch: false,
          type: 'app',
          pattern: ['src/routes'],
        },
      ],
      // File-level classification: a module's index.js is its public
      // boundary. Every cross-module policy below requires the target file
      // to carry the "modulePublic" category, so importing anything else
      // from another module fails boundaries/dependencies.
      'boundaries/files': [
        {
          pattern: 'src/modules/*/index.js',
          category: 'modulePublic',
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
              from: { element: { type: 'sharedUtils' } },
              allow: {
                to: {
                  element: { types: { anyOf: ['sharedUtils', 'sharedConstants'] } },
                },
              },
            },
            {
              from: { element: { type: 'sharedMiddlewares' } },
              allow: {
                to: {
                  element: { types: { anyOf: ['sharedLib', 'sharedUtils', 'sharedConstants'] } },
                },
              },
            },
            {
              from: { element: { type: 'sharedLib' } },
              allow: {
                to: {
                  element: { types: { anyOf: ['sharedLib', 'sharedUtils', 'sharedConstants'] } },
                },
              },
            },
            {
              from: { element: { type: 'module' } },
              allow: {
                to: {
                  element: {
                    types: { anyOf: ['sharedUtils', 'sharedLib', 'sharedMiddlewares', 'sharedConstants'] },
                  },
                },
              },
            },
            {
              from: { element: { type: 'app' } },
              allow: {
                to: {
                  element: {
                    types: { anyOf: ['sharedUtils', 'sharedLib', 'sharedMiddlewares', 'sharedConstants', 'module'] },
                  },
                },
              },
            },
            // Cross-module service composition. Backend services legitimately
            // compose other modules' services, so each edge is allowed
            // explicitly instead of moving code into shared.
            {
              from: { element: { type: 'module', captured: { moduleName: 'book-sync' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'book-lookup' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'book-sync' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'ai' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'templates' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'ai' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'ai' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'templates' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'ai' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'book-lookup' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // SDG catalogs and scope constraints have one acyclic public owner.
              from: { element: { type: 'module', captured: { moduleName: 'settings' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'sdg' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // SDG catalogs and scope constraints have one acyclic public owner.
              from: { element: { type: 'module', captured: { moduleName: 'templates' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'sdg' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // SDG catalogs and scope constraints have one acyclic public owner.
              from: { element: { type: 'module', captured: { moduleName: 'syllabus' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'sdg' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // SDG catalogs and scope constraints have one acyclic public owner.
              from: { element: { type: 'module', captured: { moduleName: 'ai' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'sdg' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // AI generation composes dean-configurable academic settings
              // (semester/AY header, term weeks) and keys its cache on them.
              from: { element: { type: 'module', captured: { moduleName: 'ai' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'settings' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'syllabus' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'settings' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'syllabus' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'templates' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Syllabus generation and revision dispatch through the ai
              // module's public API (lazy require inside the request path;
              // the module edge itself is acyclic).
              from: { element: { type: 'module', captured: { moduleName: 'syllabus' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'ai' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Annotation passes reuse the SDG mapper's chunking constants so a
              // generated document is split the same way for both passes.
              from: { element: { type: 'module', captured: { moduleName: 'annotations' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'sdg' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Generation runs the annotation pass at the same post-generation
              // points as the SDG mapping, through its public API.
              from: { element: { type: 'module', captured: { moduleName: 'ai' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'annotations' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // The explicit "Annotate draft" action runs the same pass over the
              // stored contents through the annotations module's public API.
              from: { element: { type: 'module', captured: { moduleName: 'syllabus' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'annotations' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Syllabus import resolves/creates course records through the
              // courses module's public API.
              from: { element: { type: 'module', captured: { moduleName: 'syllabus' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'courses' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Syllabus lifecycle events dispatch in-app + Gmail notifications
              // through the notifications module's public API. Call sites are
              // controllers, after the workflow service resolves.
              from: { element: { type: 'module', captured: { moduleName: 'syllabus' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'notifications' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Course roster changes notify freshly assigned instructors so
              // they can start authoring; same controller-side dispatch rule.
              from: { element: { type: 'module', captured: { moduleName: 'courses' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'notifications' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // The instructor course lookup reads the active term from the
              // settings module's public API.
              from: { element: { type: 'module', captured: { moduleName: 'courses' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'settings' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Course visibility and syllabus authorization consult the
              // SIAS term-load resolver.
              from: { element: { type: 'module', captured: { moduleName: 'courses' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'sias' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'syllabus' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'sias' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'repository' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'templates' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'repository' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'syllabus' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'dashboard' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'users' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Changing the active academic term auto-archives the prior
              // term's syllabi through the repository module, which owns
              // archive queries. Lazy require keeps the load order acyclic.
              from: { element: { type: 'module', captured: { moduleName: 'settings' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'repository' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Shared standards activation validates the template's public readiness contract.
              from: { element: { type: 'module', captured: { moduleName: 'settings' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'templates' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Settings/users controllers record system audit entries via the
              // admin module's audit service.
              from: { element: { type: 'module', captured: { moduleName: 'settings' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'admin' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              from: { element: { type: 'module', captured: { moduleName: 'users' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'admin' } }, file: { categories: 'modulePublic' } },
              },
            },
            {
              // Admin book-sync management composes the book-sync service.
              from: { element: { type: 'module', captured: { moduleName: 'admin' } } },
              allow: {
                to: { element: { types: { anyOf: ['module'] }, captured: { moduleName: 'book-sync' } }, file: { categories: 'modulePublic' } },
              },
            },
          ],
        },
      ],
      'boundaries/no-unknown-dependencies': 'error',
      'boundaries/no-unknown-files': 'error',
    },
  },
  globalIgnores([
    'node_modules/**',
    'dev.db',
    'public/**',
    'src/shared/lib/db/generated/**',
  ]),
]);
