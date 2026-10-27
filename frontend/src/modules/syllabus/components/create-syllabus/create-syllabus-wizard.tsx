"use client";

import { useActionState, useState, useEffect, useTransition } from "react";
import { motion, AnimatePresence } from "motion/react";
import type { Easing } from "motion/react";

import { Button } from "@/shared/components/ui/button";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { Stepper } from "./stepper";
import { DraftSummary } from "./draft-summary";
import { CourseStep } from "./course-step";
import { ProgramOutcomesStep } from "./program-outcomes-step";
import { CreateSyllabusSubmitForm } from "./create-syllabus-submit-form";
import { DraftCreationLoadingOverlay } from "./draft-creation-loading";
import { DuplicateSyllabusAlert } from "./duplicate-syllabus-alert";
import { ImportSyllabusDialog } from "@/modules/syllabus/components/import-syllabus-dialog";
import { ReviseFromRepositoryDialog } from "@/modules/syllabus/components/revise-from-repository-dialog";

import type { Course } from "@/modules/syllabus/types/wizard";
import type { CurriculumOption } from "@/modules/syllabus/types/curriculum";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { Template } from "@/shared/types/template";
import { createSyllabus } from "@/modules/syllabus/actions/create-syllabus.action";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { getCreationContext } from "../../actions/get-creation-context.action";
import type { SyllabusCreationContext } from "../../types/creation-context";
import { StandardChoiceFields } from "./standard-choice-fields";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import { cn } from "@/shared/utils/utils";
import type { SyllabusDraft } from "../../types/syllabus";
import { updateSyllabusSelections, updateSyllabusProgramOutcomes } from "../../actions/update-syllabus.action";
import { COURSE_SDG_SELECTION, COURSE_SDG_IDS, COURSE_DESCRIPTION_EVIDENCE, getSdgRecommendationEvidence, readSdgIds } from "@syllabus-system/shared";
import { ClickToEditField } from "../editor/click-to-edit-field";
import { SdgRecommendations } from "../sdg-recommendations";
import { requestCreationSdgSuggestions, requestSdgSuggestions } from "../../actions/sdg-suggestions.action";

function getStepVariants(direction: 1 | -1) {
  const easeOut: Easing = "easeOut";
  const easeIn: Easing = "easeIn";
  return {
    hidden: { opacity: 0, x: direction * 40 },
    visible: {
      opacity: 1,
      x: 0,
      transition: { duration: 0.28, ease: easeOut },
    },
    exit: {
      opacity: 0,
      x: direction * -40,
      transition: { duration: 0.18, ease: easeIn },
    },
  };
}

export function CreateSyllabusWizard({
  courses,
  templates,
  curricula,
  courseId,
  curriculumId,
  templateId,
  sharedDefaultTemplateId,
  importedDraft,
}: {
  courses: Course[];
  templates: Template[];
  curricula: CurriculumOption[];
  courseId?: string;
  curriculumId?: string;
  templateId?: string;
  sharedDefaultTemplateId?: string | null;
  importedDraft?: SyllabusDraft;
}) {
  const [step, setStep] = useState(importedDraft ? 2 : 1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [selectedCourseId, setSelectedCourseId] = useState(() => {
    if (importedDraft?.courseId) return importedDraft.courseId;
    const available = courses.filter((course) => !course.locked && !course.creationDisabledReason);
    if (courseId && available.some((course) => course.id === courseId)) return courseId;
    return available.length === 1 ? available[0].id : "";
  });
  const [selectedOutcomeIds, setSelectedOutcomeIds] = useState<string[]>(importedDraft?.selectedProgramOutcomeIds?.length
    ? importedDraft.selectedProgramOutcomeIds : importedDraft?.selectedProgramOutcomes.map(outcome => outcome.id) ?? []);
  const [selectedCurriculumId, setSelectedCurriculumId] = useState(importedDraft?.curriculumId ?? curriculumId ?? "");
  const [context, setContext] = useState<SyllabusCreationContext | null>(importedDraft?.standardsContext ?? null);
  const [contextError, setContextError] = useState("");
  const [contextRequest, setContextRequest] = useState(0);
  const [choiceSelections, setChoiceSelections] = useState<Record<string, string[]>>(() => ({
    ...importedDraft?.choiceSelections,
    [COURSE_SDG_SELECTION]: importedDraft?.choiceSelections?.[COURSE_SDG_SELECTION] ?? readSdgIds(importedDraft?.contents[COURSE_SDG_IDS]),
  }));
  const [descriptionOverride, setDescriptionOverride] = useState<string>();
  const [template, setTemplate] = useState(
    () => importedDraft?.template.id ?? sharedDefaultTemplateId ?? (templateId && templates.some((t) => t.id === templateId) ? templateId : ""),
  );
  const router = useRouter();
  const pathname = usePathname();
  const detailHref = useSyllabusDetailHref();
  const [state, action, isCreating] = useActionState(
    createSyllabus,
    undefined,
  );
  const [isSavingReview, startSavingReview] = useTransition();
  const [reviewError, setReviewError] = useState("");
  const isPending = isCreating || isSavingReview;
  const selectedCourse = courses.find((c) => c.id === selectedCourseId);
  const placementIds = selectedCourse?.curriculumIds ?? (selectedCourse?.curriculumId ? [selectedCourse.curriculumId] : []);
  const placementId = importedDraft?.curriculumId ?? (placementIds.includes(selectedCurriculumId) ? selectedCurriculumId : placementIds.length === 1 ? placementIds[0] : "");
  const loadingContext = !!selectedCourseId && !!placementId && !context && !contextError;
  useEffect(() => {
    let active = true;
    if (importedDraft?.standardsContext) return;
    if (!selectedCourseId || !placementId) return;
    void getCreationContext(selectedCourseId, placementId).then((result) => {
      if (!active) return;
      if (!result.ok) { setContextError(result.error); return; }
      setContext(result.data);
      if (result.data.templateId) setTemplate(result.data.templateId);
    });
    return () => { active = false; };
  }, [selectedCourseId, placementId, contextRequest, importedDraft]);
  const isSharedTemplate = !!context?.templateId && (!importedDraft || !!importedDraft.standardsContext?.templateId);
  const importedEvidence = importedDraft ? getSdgRecommendationEvidence(importedDraft.template.structure, importedDraft.contents) : undefined;
  const courseDescription = descriptionOverride ?? (importedEvidence?.description || context?.courseDescription || "");
  const descriptionField = importedDraft?.template.structure.variables?.find(field => field.binding === "course_description");
  const reviewContents = { ...importedDraft?.contents, [descriptionField?.name ?? COURSE_DESCRIPTION_EVIDENCE]: courseDescription };
  const evidence = getSdgRecommendationEvidence(importedDraft?.template.structure ?? {}, reviewContents);
  const sdgCatalog = context?.choiceCatalogs.find(catalog => catalog.key === "sdg");
  const courseSdgIds = choiceSelections[COURSE_SDG_SELECTION] ?? [];
  const selectedTemplate = templates.find((t) => t.id === template);
  const availableOutcomes = isSharedTemplate ? context.outcomes : selectedTemplate?.programOutcomes ?? [];
  const selectedProgramOutcomes = availableOutcomes
    .filter((outcome) => selectedOutcomeIds.includes(outcome.id))
    .map((outcome) => ({
      // Keep the template's PO id. Renumbering by selection order makes the
      // backend resolve a different row for each selected PO.
      id: outcome.id,
      text: outcome.text.replace(/^PO\s*\d+\s*:\s*/i, "").trim(),
    }));
  const sortedTemplates = [...templates].sort((a, b) => {
    if (a.status === "active" && b.status !== "active") return -1;
    if (b.status === "active" && a.status !== "active") return 1;
    return a.name.localeCompare(b.name);
  });

  function handleTemplateChange(templateId: string) {
    setTemplate(templateId);
    setSelectedOutcomeIds([]);
  }
  function handleCourseChange(courseId: string) {
    setSelectedCourseId(courseId);
    setContext(null);
    setContextError("");
    setSelectedOutcomeIds([]);
    setChoiceSelections({});
    setDescriptionOverride(undefined);
    setContextRequest((current) => current + 1);
  }
  function handlePlacementChange(placement: string) {
    setSelectedCurriculumId(placement);
    setContext(null);
    setContextError("");
    setSelectedOutcomeIds([]);
    setChoiceSelections({});
    setDescriptionOverride(undefined);
  }

  useActionFeedback({
    state: state,
    successMessage: "Created syllabus draft.",
    errorMessage: "Could not create syllabus draft. Try again.",
    onSuccess: () => {
      if (!state?.syllabusId) return;
      router.push(detailHref(state.syllabusId, { edit: true }));
    },
  });

  const duplicate = state && !state.success && "duplicate" in state ? state.duplicate : null;

  const standardsReady = !loadingContext && !contextError &&
    (isSharedTemplate ? context.readiness.length === 0 : !!context || !!importedDraft);
  const hasChoices = !!context?.choiceCatalogs.some(catalog => catalog.fieldNames.length > 0);
  const requiredChoicesSelected = courseDescription.length <= 20000 && courseSdgIds.length > 0 && !!context && context.choiceCatalogs.every((catalog) => catalog.requiredFields.every((field) => (choiceSelections[field]?.length ?? 0) > 0));
  const courseSelectionReady =
    !!importedDraft ||
    (!!selectedCourse && !selectedCourse.locked && !selectedCourse.creationDisabledReason);
  const canNext = standardsReady && courseSelectionReady && (
    (step === 1 && !!template && !!selectedCourseId) ||
    (step === 2 && (selectedOutcomeIds.length > 0 || !!importedDraft && availableOutcomes.length === 0) && requiredChoicesSelected));

  const nextLabel = "Next: Program Outcomes";
  const backLabel = importedDraft ? "Open Draft" : step === 1 ? "Cancel" : "Back";

  function handleBack() {
    if (importedDraft) { router.push(detailHref(importedDraft.id, { edit: true })); return; }
    if (step === 1) router.back();
    else {
      setDirection(-1);
      setStep((s) => s - 1);
    }
  }

  function handleNext() {
    if (step < 2) {
      setDirection(1);
      setStep((s) => s + 1);
    }
  }

  function handleGoToStep(s: number) {
    if (importedDraft) return;
    setDirection(s > step ? 1 : -1);
    setStep(s);
  }

  function handleSaveImportedSelections() {
    if (!importedDraft || !canNext) return;
    setReviewError("");
    startSavingReview(async () => {
      const result = isSharedTemplate
        ? await updateSyllabusSelections(importedDraft.id, reviewContents, selectedOutcomeIds,
          choiceSelections, context?.revision, importedDraft.updatedAt ?? undefined, true)
        : await updateSyllabusProgramOutcomes(importedDraft.id, reviewContents, selectedProgramOutcomes, importedDraft.updatedAt ?? undefined, choiceSelections);
      if (!result.ok) { setReviewError(result.error ?? "Could not save selections. Retry your changes."); return; }
      router.push(detailHref(importedDraft.id, { edit: true }));
    });
  }

  const stepVariants = getStepVariants(direction);

  return (
    <motion.div
      className="flex h-screen overflow-hidden bg-background"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      <h1 className="sr-only">{importedDraft ? "Review Syllabus" : "Create Syllabus"}</h1>
      <motion.div
        initial={{ x: -40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="hidden md:flex shrink-0"
      >
        <DraftSummary
          step={step}
          selectedCourse={selectedCourse}
          selectedOutcomeCount={selectedOutcomeIds.length}
          onGoToStep={handleGoToStep}
          canChangeCourse={!importedDraft}
        />
      </motion.div>

      <motion.div
        className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden"
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.35, ease: "easeOut", delay: 0.05 }}
      >
        <div className="flex items-center justify-between px-4 sm:px-8 py-2.5 sm:py-3 border-b border-border shrink-0 bg-background gap-3">
          <Button
            variant="ghost"
            onClick={handleBack}
            aria-label={importedDraft ? "Open reviewed draft" : "Create Syllabus"}
            className="shrink-0"
          >
            <ArrowLeft data-icon="inline-start" className="size-4 sm:size-5" />
            <span className="hidden sm:inline">{importedDraft ? "Review Syllabus" : "Create Syllabus"}</span>
          </Button>

          <div className="flex items-center gap-2 shrink-0">
            {/* Deliberately not seeded with the current course, placement, or outcome
                picks: the importer resolves those from the file, and a preselected
                course makes it skip detection and bind the draft to the wrong course. */}
            {!importedDraft && <ImportSyllabusDialog
              triggerLabel="Import from File"
              hideLabelOnMobile
              variant="secondary"
              templateId={template || undefined}
              sharedTemplate={isSharedTemplate || !!sharedDefaultTemplateId}
              templates={templates}
              curricula={curricula}
            />}
            {!importedDraft && <ReviseFromRepositoryDialog
              triggerLabel="Revise from Repository"
              hideLabelOnMobile
              variant="outline"
              courseId={selectedCourseId ?? undefined}
              curriculumId={placementId || undefined}
              sharedTemplateId={context?.templateId ?? sharedDefaultTemplateId}
              templates={templates}
            />}
            <StatusBadge status="Draft" shape="pill" />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 sm:gap-4 px-4 sm:px-8 py-3 sm:py-4 overflow-hidden">
          <Stepper step={step} />
          {importedDraft && <p className="text-sm text-muted-foreground">Review the outcomes and choices matched from the source syllabus, then continue to the draft.</p>}
          {reviewError && <Alert variant="destructive"><AlertTitle>Could not save selections</AlertTitle><AlertDescription>{reviewError}</AlertDescription></Alert>}
          {step === 1 && selectedCourse && placementIds.length > 1 && <Field><FieldLabel>Program and curriculum placement</FieldLabel><Select value={placementId} onValueChange={handlePlacementChange}><SelectTrigger aria-label="Program and curriculum placement"><SelectValue placeholder="Select the program for this syllabus" /></SelectTrigger><SelectContent><SelectGroup>{placementIds.map((id) => { const placement = curricula.find((item) => item.id === id); return <SelectItem key={id} value={id}>{placement?.program?.name ? `${placement.program.name} · ` : ""}{placement?.name ?? id}</SelectItem>; })}</SelectGroup></SelectContent></Select></Field>}
          {loadingContext && <p role="status" className="text-sm text-muted-foreground">Loading program standards and grading…</p>}
          {pathname.startsWith("/program-chair") && (contextError || context?.readiness.length) ? <Link className="text-sm underline underline-offset-4" href="/program-chair/settings">Open program standards settings</Link> : null}
          {(contextError || (isSharedTemplate && context.readiness.length > 0)) && <Alert variant="destructive"><AlertTitle>Course standards need attention</AlertTitle><AlertDescription>{contextError || context?.readiness.join(" ")} Contact your program chair or dean staff to update Settings.</AlertDescription></Alert>}
          {isSharedTemplate && context.readiness.length === 0 && <p className="text-sm text-muted-foreground">{context.grading.type} grading: class standing {context.grading.classStanding}%, examination {context.grading.examination}%, project {context.grading.project}%. {Object.values(context.signatories).map((signatory) => `${signatory.designation}: ${signatory.name}`).join(" · ")}</p>}

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              {step === 1 && (
                <CourseStep
                  selectedCourseId={selectedCourseId}
                  onSelectCourse={handleCourseChange}
                  courses={courses}
                  template={template}
                  templates={sortedTemplates}
                  onTemplateChange={handleTemplateChange}
                  sharedTemplate={isSharedTemplate || !!sharedDefaultTemplateId}
                />
              )}
              {step === 2 && (
                <div className={cn("grid min-h-0 flex-1 gap-4 overflow-y-auto lg:overflow-hidden", hasChoices && "lg:grid-cols-3")}><div className={cn("min-h-80 lg:min-h-0", hasChoices && "lg:col-span-2")}><ProgramOutcomesStep
                  availableOutcomes={availableOutcomes}
                  selectedOutcomeIds={selectedOutcomeIds}
                  onSelectedOutcomeIdsChange={setSelectedOutcomeIds}
                /></div>{hasChoices && <div className="flex flex-col gap-6 overflow-y-auto px-1 pb-4">
                  <div className="flex flex-col gap-2">
                    <h2 className="text-sm font-semibold">Course SDGs — Required · {courseSdgIds.length} selected</h2>
                    <p className="text-xs text-muted-foreground">Select at least one goal using SAM suggestions or the official catalog.</p>
                    <a href="#course-sdg-options" className="text-xs underline underline-offset-4">Select SDGs manually</a>
                  </div>
                  <div className="flex flex-col gap-2">
                    <ClickToEditField label="Course description" defaultAlignment="left" value={courseDescription} onChange={setDescriptionOverride} readOnly={isPending} placeholder="Add a course description for SAM recommendations…" />
                    <p className="text-xs text-muted-foreground">Changes apply to this syllabus only, not the course catalog.</p>
                    {courseDescription.length > 20000 && <p role="alert" className="text-xs text-destructive">Keep the course description within 20,000 characters.</p>}
                  </div>
                  {sdgCatalog && <SdgRecommendations key={`${selectedCourseId}:${placementId}:${importedDraft?.id ?? "new"}`}
                    options={sdgCatalog.options} selectedIds={courseSdgIds} evidenceKey={JSON.stringify([selectedCourseId, placementId, evidence.description, evidence.topics])}
                    hasEvidence={evidence.hasEvidence && courseDescription.length <= 20000} disabled={isPending}
                    request={() => importedDraft ? requestSdgSuggestions(importedDraft.id, reviewContents) : requestCreationSdgSuggestions(selectedCourseId, placementId, courseDescription)}
                    onSelect={ids => setChoiceSelections(current => ({ ...current, [COURSE_SDG_SELECTION]: ids }))} />}
                  <StandardChoiceFields catalogs={context!.choiceCatalogs} selections={choiceSelections} onChange={(fieldName, ids) => setChoiceSelections((current) => ({ ...current, [fieldName]: ids }))} disabled={isPending} />
                </div>}</div>
              )}
            </motion.div>
          </AnimatePresence>

          {duplicate && (
            <DuplicateSyllabusAlert
              message={duplicate.message}
              onOpen={() =>
                router.push(
                  detailHref(duplicate.existingSyllabusId, { edit: true }),
                )
              }
            />
          )}
        </div>

        <motion.div
          className="shrink-0 border-t border-border px-4 sm:px-8 py-3 sm:py-4 flex items-center justify-between bg-background"
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.15, ease: "easeOut" }}
        >
          <Button variant="outline" onClick={handleBack}>
            {step > 1 && (
              <ArrowLeft data-icon="inline-start" className="size-3.5 sm:size-4" />
            )}
            {backLabel}
          </Button>

          {step < 2 ? (
            !canNext ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <Button disabled>
                      {nextLabel}
                      <ArrowRight data-icon="inline-end" className="size-3.5 sm:size-4" />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6}>
                  {!selectedCourseId && !template
                    ? "Select a course and a template to continue."
                    : !selectedCourseId
                      ? "Select a course to continue."
                      : "Select a template to continue."}
                </TooltipContent>
              </Tooltip>
            ) : (
              <Button onClick={handleNext}>
                {nextLabel}
                <ArrowRight data-icon="inline-end" className="size-3.5 sm:size-4" />
              </Button>
            )
          ) : importedDraft ? (
            <Button onClick={handleSaveImportedSelections} disabled={isPending || !canNext}>
              {isSavingReview ? "Saving selections…" : "Continue to Syllabus"}
              <ArrowRight data-icon="inline-end" className="size-3.5 sm:size-4" />
            </Button>
          ) : (
            <CreateSyllabusSubmitForm
              action={action}
              courseId={selectedCourseId}
              templateId={template}
              curriculumId={placementId}
              selectedProgramOutcomes={selectedProgramOutcomes}
              selectedProgramOutcomeIds={isSharedTemplate ? selectedOutcomeIds : undefined}
              choiceSelections={choiceSelections}
              courseDescription={descriptionOverride}
              disabled={isPending || !canNext || courseDescription.length > 20000}
            />
          )}
        </motion.div>
      </motion.div>

      <DraftCreationLoadingOverlay open={isPending} />
    </motion.div>
  );
}
