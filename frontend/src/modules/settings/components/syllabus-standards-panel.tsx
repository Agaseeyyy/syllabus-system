import { requireUser } from "@/shared/lib/auth/require-user";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Separator } from "@/shared/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { getSyllabusStandards } from "../data/get-syllabus-standards";
import { getSettings } from "../data/get-settings";
import { ProgramSignatoriesBlock } from "./program-signatories-block";
import { SelectionListsBlock } from "./selection-lists-block";
import { SharedStandardsEditor } from "./shared-standards-editor";
import { SyllabusPoliciesEditor } from "./syllabus-policies-editor";

export async function SyllabusStandardsPanel() {
  const [result, session, settings] = await Promise.all([
    getSyllabusStandards(),
    requireUser(["ADMIN", "STAFF", "PC"]),
    getSettings(),
  ]);
  if (!result.ok)
    return (
      <Alert variant="destructive">
        <AlertTitle>Standards unavailable</AlertTitle>
        <AlertDescription>{result.error}</AlertDescription>
      </Alert>
    );
  const {
    programs,
    catalogs,
    courseOutcomeCatalogs,
    coursesByProgram,
    courseOutcomeError,
    templates,
  } = result.data;
  const canManageShared = session.user.role === "ADMIN" || session.user.role === "STAFF";
  const canManageProgramOutcomes = session.user.role === "ADMIN" || session.user.role === "PC";
  const canManageProgramChair = canManageProgramOutcomes || session.user.role === "STAFF";
  const canManageProgramLists =
    session.user.role === "ADMIN" || session.user.role === "STAFF" || session.user.role === "PC";
  const existingCatalogKeys = catalogs.map((catalog) => ({
    scopeKey: catalog.scopeKey,
    key: catalog.key,
  }));
  const showShared = canManageShared && settings.ok;
  return (
    <div className="flex flex-col gap-8">
      <Alert>
        <AlertTitle>Standards follow the syllabus program</AlertTitle>
        <AlertDescription>
          Editable drafts use current standards. Submitted and approved syllabi retain their
          recorded values. Select outcomes to include their linked program indicators.
        </AlertDescription>
      </Alert>
      <Tabs defaultValue={showShared ? "shared" : "programs"}>
        <TabsList
          className={
            showShared ? "grid h-auto w-full grid-cols-3" : "grid h-auto w-full grid-cols-2"
          }
        >
          {showShared && (
            <TabsTrigger className="min-w-0" value="shared">
              Shared CCS
            </TabsTrigger>
          )}
          <TabsTrigger className="min-w-0" value="programs">
            Programs
          </TabsTrigger>
          <TabsTrigger className="min-w-0" value="lists">
            Lists
          </TabsTrigger>
        </TabsList>

        {showShared && (
          <TabsContent forceMount value="shared" className="mt-6 data-[state=inactive]:hidden">
            <SharedStandardsEditor
              key={settings.data.standardsRevision ?? 0}
              settings={settings.data}
              templates={templates}
            />
            <Separator className="my-6" />
            <SyllabusPoliciesEditor key={`policies-${settings.data.standardsRevision ?? 1}`} settings={settings.data} />
          </TabsContent>
        )}

        <TabsContent
          forceMount
          value="programs"
          className="mt-6 data-[state=inactive]:hidden"
        >
          <div className="flex flex-col gap-5">
            <div>
              <h2 className="text-lg font-semibold">Program signatories and outcomes</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Dean Staff can maintain each program chair signatory. Program chairs maintain the
                outcome and program indicator catalogs.
              </p>
            </div>
            <ProgramSignatoriesBlock
              programs={programs}
              coursesByProgram={coursesByProgram}
              courseOutcomeCatalogs={courseOutcomeCatalogs}
              courseOutcomeError={courseOutcomeError}
              canManageProgramChair={canManageProgramChair}
              canManageProgramOutcomes={canManageProgramOutcomes}
            />
          </div>
        </TabsContent>

        <TabsContent forceMount value="lists" className="mt-6 data-[state=inactive]:hidden">
          <div className="mb-5">
            <h2 className="text-lg font-semibold">Selection lists</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Maintain options here, then map a shared list to a field in Template Configuration. A
              program can override that list’s options with the same key; fixed fields keep their
              template content when no active options are available.
            </p>
          </div>
          <SelectionListsBlock
            catalogs={catalogs}
            programs={programs}
            existingCatalogKeys={existingCatalogKeys}
            canManageShared={canManageShared}
            canManageProgramLists={canManageProgramLists}
            sharedCatalogs={catalogs.filter((item) => !item.programId && item.key !== "sdg")}
            scopes={[
              ...(canManageShared ? [{ programId: null, label: "Shared CCS settings" }] : []),
              ...(canManageProgramLists
                ? programs.map((program) => ({ programId: program.id, label: program.name }))
                : []),
            ]}
            defaultTemplateId={settings.ok ? settings.data.defaultTemplateId ?? null : null}
            programCount={programs.length}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
