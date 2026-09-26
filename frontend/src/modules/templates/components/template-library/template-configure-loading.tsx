"use client";

import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import {
  WorkspaceSidebar,
  type WorkspaceSectionItem,
} from "@/shared/components/workspace";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import { TemplateStructureHeader } from "./template-structure-header";
import { TemplateSheetLoadingState } from "./template-sheet-state";

const noop = () => {};

const emptyStructure: TemplateStructure = { variables: [], loops: [] };
const emptyFields: LockedFieldsState = {};

// Mirror of a CMU syllabus outline so the sidebar skeleton shimmers real rows
// instead of hand-drawn mock boxes; phantom-ui measures this component's DOM.
const skeletonSections: WorkspaceSectionItem[] = [
  { id: "skeleton-1", title: "Document Header", variableCount: 4, loopCount: 0, lockedCount: 2 },
  { id: "skeleton-2", title: "Course Information", variableCount: 6, loopCount: 0, lockedCount: 3 },
  { id: "skeleton-3", title: "Course Outcomes", variableCount: 2, loopCount: 1, lockedCount: 0 },
  { id: "skeleton-4", title: "Teaching-Learning Plan", variableCount: 1, loopCount: 1, lockedCount: 0 },
  { id: "skeleton-5", title: "Constructive Alignment", variableCount: 0, loopCount: 1, lockedCount: 0 },
  { id: "skeleton-6", title: "Grading System", variableCount: 3, loopCount: 1, lockedCount: 1 },
  { id: "skeleton-7", title: "Approval and Signatories", variableCount: 2, loopCount: 0, lockedCount: 2 },
];

// Single-sourced studio body: the configure-route Suspense fallback and the
// workspace's own loading branch both render this, so the geometry can never
// drift between the two loading phases.
export function TemplateStudioLoadingBody({
  variant = "fetch",
}: {
  variant?: "ai" | "fetch";
}) {
  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <div className="hidden lg:flex">
        <WorkspaceSidebar
          sections={skeletonSections}
          activeSectionId=""
          onSelectSection={noop}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TemplateSheetLoadingState variant={variant} />
      </div>
    </div>
  );
}

export function TemplateConfigureLoading({ backHref }: { backHref: string }) {
  return (
    <PhantomSkeleton>
      <div className="flex h-svh w-full flex-col overflow-hidden bg-background">
        <TemplateStructureHeader
          template={null}
          backHref={backHref}
          isSidebarOpen
          onToggleSidebar={noop}
          isPreviewOpen={false}
          onTogglePreview={noop}
          isReanalyzing={false}
          loading
          hasConfig={false}
          structure={emptyStructure}
          lockedFields={emptyFields}
          defaultFields={emptyFields}
          onReanalyze={noop}
          formAction={undefined}
        />
        <main className="flex min-h-0 flex-1 overflow-hidden bg-background">
          <TemplateStudioLoadingBody />
        </main>
      </div>
    </PhantomSkeleton>
  );
}
