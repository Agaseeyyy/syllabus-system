// Public interface of the admin module. Other modules must import through this
// barrel — never from components/*, actions/* or data/* directly — so admin
// internals can move without breaking consumers. Files inside the module may
// still import their own siblings directly, and the route files under `src/app`
// compose the module as the application's wiring layer.

// AiConfigForm is a "use client" component, safe to mount from any client tree.
// AiPublicConfig is type-only, so it erases at compile time and never drags the
// server-only data layer into a client bundle.
export { AiConfigForm } from "./components/ai-config-form";
export { AiUsageCard } from "./components/ai-usage-card";
export type { AiPublicConfig } from "./data/get-ai-config";
export type { AiUsageData } from "./data/get-ai-usage";
