// Public interface of the repository module. Other modules must import through
// this barrel — never from components/*, data/* or hooks/* directly — so
// repository internals can move without breaking consumers. Files inside the
// module may still import their own siblings directly, and the route files
// under `src/app` compose the module as the application's wiring layer.

export { useRepositoryPreview } from "./hooks/use-repository-preview";
export { useRepositoryItems } from "./hooks/use-repository-items";
export { RepositoryCompareDialog } from "./components/repository-compare-dialog";
export type {
  CompareCandidate,
  CompareSource,
} from "./components/repository-compare-dialog";
export type { RepositoryItem } from "./types/repository";
