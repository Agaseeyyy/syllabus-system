import type { WorkspaceSectionItem } from "@/shared/components/workspace";
import { groupManagedSignatoryVariables, type TemplateDocumentSection } from "@/modules/templates";
import type { ActivityLog } from "@/shared/types/approval";

interface SidebarSectionsInput {
  docSections: TemplateDocumentSection[];
  isFieldLockedByOther: (key: string) => boolean;
  getFieldLockedByName: (key: string) => string;
  openRevisionLogs: ActivityLog[];
  pendingAiByKey: Record<string, unknown>;
  progressBySection: Record<string, { completed: number; total: number } | undefined>;
}

export function buildSidebarSections({
  docSections,
  isFieldLockedByOther,
  getFieldLockedByName,
  openRevisionLogs,
  pendingAiByKey,
  progressBySection,
}: SidebarSectionsInput): WorkspaceSectionItem[] {
  return docSections.map((ds) => {
    const varNames = ds.variables.map((v) => v.name);
    const loopNames = ds.loops.map((l) => l.name);
    const allKeys = [...varNames, ...loopNames];
    const isLocked = allKeys.some((k) => isFieldLockedByOther(k));
    const lockedBy = allKeys.map((k) => getFieldLockedByName(k)).find(Boolean);
    const revisionCount = openRevisionLogs.filter((log) =>
      allKeys.some((k) => log.sectionPath === k || String(log.sectionPath).toLowerCase().includes(k.toLowerCase())) ||
      (log.sectionPath && String(log.sectionPath).toLowerCase().includes(ds.title.toLowerCase()))
    ).length;
    const hasPending = allKeys.some((k) => pendingAiByKey[k] !== undefined);

    let completedCount = 0;
    let totalCount = 0;
    for (const key of allKeys) {
      const prog = progressBySection[key];
      if (prog) {
        completedCount += prog.completed;
        totalCount += prog.total;
      }
    }

    const status: "empty" | "active" | "done" =
      totalCount === 0 || completedCount >= totalCount
        ? "done"
        : completedCount === 0
          ? "empty"
          : "active";

    return {
      id: ds.id,
      title: ds.title,
      variableCount: groupManagedSignatoryVariables(ds.variables).length,
      loopCount: ds.loops.length,
      lockedCount: ds.lockedCount,
      isLockedByOther: isLocked,
      lockedByName: lockedBy,
      revisionCommentsCount: revisionCount,
      hasPendingAi: hasPending,
      progress: {
        completed: completedCount,
        total: totalCount,
        status,
      },
    };
  });
}
