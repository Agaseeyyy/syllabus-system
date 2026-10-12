// Public interface of the templates module. Other modules must import through
// this barrel — never from components/* or utils/* directly — so templates
// internals can move without breaking consumers. Files inside the module may
// still import their own siblings directly, and the route files under `src/app`
// compose the module as the application's wiring layer. Server actions are
// published from ./server-actions.ts, not here.

export { TemplateFontProvider } from "./components/template-font-provider";
export {
  buildTemplateDocumentSections,
  groupManagedSignatoryVariables,
  type TemplateDocumentSection,
  type TemplateVariableGroup,
} from "./utils/template-document-sections";
export { useActiveTemplateSection } from "./hooks/use-active-template-section";
