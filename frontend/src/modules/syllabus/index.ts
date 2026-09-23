// Public interface of the syllabus module. Other modules must import through
// this barrel — never from components/* or actions/* directly — so syllabus
// internals can move without breaking consumers. Files inside the module may
// still import their own siblings directly, and the route files under `src/app`
// compose the module as the application's wiring layer. Server actions are
// published from ./server-actions.ts, not here.

export { SyllabusDocumentRenderer } from "./components/approval/syllabus-document-renderer";
export { ActivityFeed } from "./components/approval/activity-feed";
export {
  InstructorRevisionPanel,
  InstructorRevisionPanelContent,
} from "./components/approval/instructor-revision-panel";
export { PublicSharePopover } from "./components/public-share-popover";
