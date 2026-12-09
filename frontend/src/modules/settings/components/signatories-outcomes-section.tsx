import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { requireUser } from "@/shared/lib/auth/require-user";
import { getSyllabusStandards } from "../data/get-syllabus-standards";
import { ProgramSignatoriesBlock } from "./program-signatories-block";
import { SettingsSection } from "./settings-section";

/**
 * Section two of the Program Chair settings page: the chair signature block
 * and the outcome catalogs, stacked so no third tab strip appears in a panel.
 */
export async function SignatoriesOutcomesSection() {
  const [result, session] = await Promise.all([
    getSyllabusStandards(),
    requireUser(["ADMIN", "STAFF", "PC"]),
  ]);

  if (!result.ok) {
    return (
      <SettingsSection
        id="signatories-heading"
        title="Signatories and outcomes"
        description="The chair signature block and the outcome catalogs."
      >
        <Alert variant="destructive">
          <AlertTitle>Standards unavailable</AlertTitle>
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      </SettingsSection>
    );
  }

  const { programs, courseOutcomeCatalogs, coursesByProgram, courseOutcomeError } =
    result.data;
  const canManageShared = session.user.role === "ADMIN" || session.user.role === "STAFF";
  const canManageProgramOutcomes =
    session.user.role === "ADMIN" || session.user.role === "PC";
  const canManageProgramChair = canManageProgramOutcomes || canManageShared;
  const programName = programs.length === 1 ? programs[0]?.name : null;

  return (
    <SettingsSection
      id="signatories-heading"
      title="Signatories and outcomes"
      description={
        programName
          ? `Chair signature block, outcomes and indicators, and course outcome catalogs for ${programName}.`
          : "Chair signature blocks, program outcomes and their indicators, and course outcome catalogs."
      }
    >
      <ProgramSignatoriesBlock
        layout="stack"
        programs={programs}
        coursesByProgram={coursesByProgram}
        courseOutcomeCatalogs={courseOutcomeCatalogs}
        courseOutcomeError={courseOutcomeError}
        canManageProgramChair={canManageProgramChair}
        canManageProgramOutcomes={canManageProgramOutcomes}
      />
    </SettingsSection>
  );
}
