// Backwards-compatible re-export shim.
//
// The shared schemas were split into focused files (template, syllabus,
// course, template-analysis) plus a barrel `index.ts`. This file is kept so
// any direct imports of `shared/schemas/schema` keep working. New code should
// import from `shared/schemas` (the barrel) or from `@syllabus-system/shared`.

export * from "./course.schema.js";
export * from "./syllabus.schema.js";
export * from "./template-analysis.schema.js";
export * from "./template.schema.js";
export * from "./syllabus-standards.schema.js";
export * from "./topic-citation.schema.js";
