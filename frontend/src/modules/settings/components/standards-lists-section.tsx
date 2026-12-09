import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Separator } from "@/shared/components/ui/separator";
import { requireUser } from "@/shared/lib/auth/require-user";
import { getSyllabusStandards } from "../data/get-syllabus-standards";
import { getSettings } from "../data/get-settings";
import { SelectionListsBlock } from "./selection-lists-block";
import { SettingsSection } from "./settings-section";
import { SharedStandardsEditor } from "./shared-standards-editor";
import { SyllabusPoliciesEditor } from "./syllabus-policies-editor";

/**
 * Section one of the Program Chair settings page: shared standards (when the
 * role may edit them) and the program's selection lists.
 */
export async function StandardsListsSection() {
  const [result, session, settings] = await Promise.all([
    getSyllabusStandards(),
    requireUser(["ADMIN", "STAFF", "PC"]),
    getSettings(),
  ]);

  if (!result.ok) {
    return (
      <SettingsSection
        id="standards-heading"
        title="Program standards & lists"
        description="Standards and option lists that fill template fields."
      >
        <Alert variant="destructive">
          <AlertTitle>Standards unavailable</AlertTitle>
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      </SettingsSection>
    );
  }

  const { programs, catalogs, templates } = result.data;
  const canManageShared = session.user.role === "ADMIN" || session.user.role === "STAFF";
  const canManageProgramLists =
    canManageShared || session.user.role === "PC";
  const sharedSettings = canManageShared && settings.ok ? settings.data : null;
  const existingCatalogKeys = catalogs.map((catalog) => ({
    scopeKey: catalog.scopeKey,
    key: catalog.key,
  }));
  const sharedCatalogs = catalogs.filter((item) => !item.programId && item.key !== "sdg");
  const scopes = [
    ...(canManageShared ? [{ programId: null, label: "Shared CCS settings" }] : []),
    ...(canManageProgramLists
      ? programs.map((program) => ({ programId: program.id, label: program.name }))
      : []),
  ];

  return (
    <SettingsSection
      id="standards-heading"
      title="Program standards & lists"
      description={
        sharedSettings
          ? "Shared templates, syllabus policies, and the option lists that fill template fields."
          : "Option lists that fill this program's template fields. A program list overrides a shared list with the same key."
      }
    >
      {sharedSettings ? (
        <>
          <SharedStandardsEditor
            key={sharedSettings.standardsRevision ?? 0}
            settings={sharedSettings}
            templates={templates}
          />
          <Separator />
          <SyllabusPoliciesEditor
            key={`policies-${sharedSettings.standardsRevision ?? 1}`}
            settings={sharedSettings}
          />
          <Separator />
        </>
      ) : null}
      <SelectionListsBlock
        surface="plain"
        catalogs={catalogs}
        programs={programs}
        existingCatalogKeys={existingCatalogKeys}
        canManageShared={canManageShared}
        canManageProgramLists={canManageProgramLists}
        sharedCatalogs={sharedCatalogs}
        scopes={scopes}
        defaultTemplateId={sharedSettings?.defaultTemplateId ?? null}
        programCount={programs.length}
      />
    </SettingsSection>
  );
}
