import { requireUser } from "@/shared/lib/auth/require-user";
import { ChevronDown, Plus } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Separator } from "@/shared/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { getSyllabusStandards } from "../data/get-syllabus-standards";
import { getSettings } from "../data/get-settings";
import { ProgramStandardsEditor } from "./program-standards-editor";
import { ChoiceCatalogEditor } from "./choice-catalog-editor";
import { SharedStandardsEditor } from "./shared-standards-editor";
import { SyllabusPoliciesEditor } from "./syllabus-policies-editor";
import { CourseOutcomeStandardsEditor } from "./course-outcome-standards-editor";
import { ProgramStandardsWorkspace } from "./program-standards-workspace";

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
          {programs.length ? (
            <div className="flex flex-col gap-5">
              <div>
                <h2 className="text-lg font-semibold">Program signatories and outcomes</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Dean Staff can maintain each program chair signatory. Program chairs maintain the
                  outcome and program indicator catalogs.
                </p>
              </div>
              {courseOutcomeError && canManageProgramOutcomes && (
                <Alert variant="destructive">
                  <AlertTitle>Course outcomes unavailable</AlertTitle>
                  <AlertDescription>{courseOutcomeError}</AlertDescription>
                </Alert>
              )}
              <div className="flex flex-col gap-3">
                {programs.map((program) => {
                  const programCourseCatalogs = courseOutcomeCatalogs.filter(
                    (catalog) => catalog.programId === program.id,
                  );

                  return (
                    <details
                      key={program.id}
                      className="group rounded-lg border bg-card open:shadow-sm"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
                        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="font-medium">{program.name}</span>
                          <Badge variant="outline">
                            {canManageProgramOutcomes
                              ? `Revision ${program.standards.revision}`
                              : "Chair signatory editable"}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {program.standards.outcomes.length} outcomes
                          </span>
                        </span>
                        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                      </summary>
                      <Separator />
                      <div className="px-4 py-4">
                        <ProgramStandardsWorkspace
                          programOutcomeCount={program.standards.outcomes.length}
                          courseCount={(coursesByProgram[program.id] ?? []).length}
                          programStandards={
                            <ProgramStandardsEditor
                              key={`${program.id}-${program.standards.revision}`}
                              name={program.name}
                              standards={program.standards}
                              canEditChair={canManageProgramChair}
                              canEditOutcomes={canManageProgramOutcomes}
                              showHeading={false}
                            />
                          }
                          courseOutcomes={
                            canManageProgramOutcomes ? (
                              <CourseOutcomeStandardsEditor
                                key={`${program.id}-${programCourseCatalogs
                                  .map((catalog) => `${catalog.courseId}:${catalog.revision}`)
                                  .join("|")}`}
                                programId={program.id}
                                courses={coursesByProgram[program.id] ?? []}
                                catalogs={programCourseCatalogs}
                                canEdit
                              />
                            ) : undefined
                          }
                        />
                      </div>
                    </details>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No program is assigned to this account. Ask an administrator to set the program
              assignment.
            </p>
          )}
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
          <div className="flex flex-col gap-3">
            {catalogs.map((catalog) => {
              const owner = catalog.programId
                ? (programs.find((program) => program.id === catalog.programId)?.name ?? "Program")
                : "Shared CCS settings";
              const activeOptions = catalog.options.filter((option) => !option.archived).length;

              return (
                <details
                  key={catalog.id}
                  className="group rounded-lg border bg-card open:shadow-sm"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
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
                  <div className="px-4 py-4">
                    <ChoiceCatalogEditor
                      key={`${catalog.id}-${catalog.revision}`}
                      catalog={catalog}
                      programId={catalog.programId}
                      canEdit={catalog.programId ? canManageProgramLists : canManageShared}
                      sharedCatalogs={catalogs.filter((item) => !item.programId && item.key !== "sdg")}
                      showHeading={false}
                    />
                  </div>
                </details>
              );
            })}
            <details className="group rounded-lg border border-dashed bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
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
              <div className="border-t px-4 py-4">
                <ChoiceCatalogEditor
                  key={`new-${catalogs.length}-${settings.ok ? settings.data.defaultTemplateId ?? "none" : "none"}`}
                  programId={canManageShared ? null : (programs[0]?.id ?? null)}
                  canEdit={canManageShared || (canManageProgramLists && programs.length > 0)}
                  sharedCatalogs={catalogs.filter((item) => !item.programId && item.key !== "sdg")}
                  existingCatalogKeys={existingCatalogKeys}
                  scopes={[
                    ...(canManageShared ? [{ programId: null, label: "Shared CCS settings" }] : []),
                    ...(canManageProgramLists
                      ? programs.map((program) => ({ programId: program.id, label: program.name }))
                      : []),
                  ]}
                  showHeading={false}
                />
              </div>
            </details>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
