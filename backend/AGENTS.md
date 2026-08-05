<!-- Folder-Conventions-Start -->

POLICY: Folder Conventions — lib vs utils (enforced by eslint-plugin-boundaries)
Version: 1.0

- `utils/` = pure, deterministic helpers: no side effects, no server imports.
  One file per concern (AppError, formatting, parsing).
- `constants/` = pure domain data: roles, MIME types, route paths. No imports
  of project code.
- `lib/` = shared server-coupled instances/helpers: db/client config, auth
  instance, multer config, impure conversion helpers (file I/O, external
  tools).
- `middlewares/` = Express glue layer: auth/requireRole/error handlers and
  upload wrapper. Own layer because it consumes lib instances but is not
  itself a config/instance concern. May import `lib/`, `utils/`, and
  `constants/`.
- Shared layer: `src/shared/utils` may NOT import `src/shared/lib` or
  `src/shared/middlewares` (enforced in eslint.config.mjs via
  sharedUtils/sharedConstants/sharedLib/sharedMiddlewares elements; lib,
  middlewares, and utils may import constants; lib and middlewares may
  import utils; middlewares may import lib). All may import anything from
  node_modules.
- Module level (convention + enforced): `src/modules/*` may import
  `src/shared/utils`, `src/shared/constants`, `src/shared/lib`, and
  `src/shared/middlewares` only. Cross-module imports are
  DISALLOWED by default; each legitimate edge (e.g. book-sync → book-lookup,
  syllabus → templates) must be allowed explicitly in eslint.config.mjs with a
  comment explaining why.
- `src/routes` (app layer) may import any module or shared file — it is the
  single composition point that mounts all module routers.
- Prisma client output lives in `src/shared/lib/db/generated` (gitignored,
  generated via `prisma generate`); it is excluded from boundary checks.

<!-- Folder-Conventions-End -->
