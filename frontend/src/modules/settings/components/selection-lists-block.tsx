import { ChevronDown, Plus } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Separator } from "@/shared/components/ui/separator";
import type { ChoiceCatalog } from "../types/standards";
import { ChoiceCatalogEditor } from "./choice-catalog-editor";

type SelectionListsBlockProps = {
  catalogs: ChoiceCatalog[];
  programs: { id: string; name: string }[];
  existingCatalogKeys: { scopeKey: string; key: string }[];
  canManageShared: boolean;
  canManageProgramLists: boolean;
  sharedCatalogs: ChoiceCatalog[];
  scopes: { programId: string | null; label: string }[];
  defaultTemplateId: string | null;
  programCount: number;
  /**
   * `card` keeps the bordered disclosures used on the Dean Staff / Admin tabs.
   * `plain` draws the same list with dividers only, for a list that already
   * sits on a card surface.
   */
  surface?: "card" | "plain";
};

export function SelectionListsBlock({
  catalogs,
  programs,
  existingCatalogKeys,
  canManageShared,
  canManageProgramLists,
  sharedCatalogs,
  scopes,
  defaultTemplateId,
  programCount,
  surface = "card",
}: SelectionListsBlockProps) {
  const plain = surface === "plain";
  const rowClass = plain
    ? "group"
    : "group rounded-lg border border-border bg-card open:shadow-sm";
  const summaryClass = plain
    ? "flex cursor-pointer list-none items-center justify-between gap-3 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden"
    : "flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden";
  const bodyClass = plain ? "py-4" : "px-4 py-4";

  return (
    <div className={plain ? "flex flex-col divide-y divide-border" : "flex flex-col gap-3"}>
      {catalogs.map((catalog) => {
        const owner = catalog.programId
          ? (programs.find((program) => program.id === catalog.programId)?.name ?? "Program")
          : "Shared CCS settings";
        const activeOptions = catalog.options.filter((option) => !option.archived).length;

        return (
          <details key={catalog.id} className={rowClass}>
            <summary className={summaryClass}>
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">{catalog.label}</span>
                {catalog.key === "sdg" && (
                  <Badge variant="outline">Official SDG catalog</Badge>
                )}
                <span className="text-xs text-muted-foreground">
                  {owner} · {activeOptions} {activeOptions === 1 ? "option" : "options"}
                </span>
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <Separator />
            <div className={bodyClass}>
              <ChoiceCatalogEditor
                key={`${catalog.id}-${catalog.revision}`}
                catalog={catalog}
                programId={catalog.programId}
                canEdit={catalog.programId ? canManageProgramLists : canManageShared}
                sharedCatalogs={sharedCatalogs}
                showHeading={false}
              />
            </div>
          </details>
        );
      })}
      <details className={plain ? "group" : "group rounded-lg border border-dashed bg-card"}>
        <summary className={summaryClass}>
          <span className="flex min-w-0 items-center gap-2">
            <Plus className="size-4 shrink-0 text-muted-foreground" />
            <span>
              <span className="block font-medium">Create a selection list</span>
              <span className="block text-xs text-muted-foreground">
                Add a named list of options, then connect it to a template field.
              </span>
            </span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className={plain ? "border-t pb-4 pt-4" : "border-t px-4 py-4"}>
          <ChoiceCatalogEditor
            key={`new-${catalogs.length}-${defaultTemplateId ?? "none"}`}
            programId={canManageShared ? null : (programs[0]?.id ?? null)}
            canEdit={canManageShared || (canManageProgramLists && programCount > 0)}
            sharedCatalogs={sharedCatalogs}
            existingCatalogKeys={existingCatalogKeys}
            scopes={scopes}
            showHeading={false}
          />
        </div>
      </details>
    </div>
  );
}
