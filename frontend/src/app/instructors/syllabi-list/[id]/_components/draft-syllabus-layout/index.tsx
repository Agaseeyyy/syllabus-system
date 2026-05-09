"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { updateSyllabus } from "@/actions/syllabus.action";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
  getEditableSections,
  getSectionProgress,
  normalizeDraftContents,
} from "@/utils/syllabus.utils";
import { DraftHeader } from "../draft-header";
import {
  SyllabusStructureSidebar,
  SyllabusStructureSidebarContent,
} from "../syllabus-structure-sidebar";
import { AICopilotPanel } from "../ai-copilot-panel";
import { SyllabusSectionEditor } from "../syllabus-section-editor";
import type {
  SyllabusContents,
  SyllabusDraft,
  SyllabusDraftFormValues,
} from "../../types";

export function DraftSyllabusLayout({ syllabi }: { syllabi: SyllabusDraft }) {
  const structure = syllabi.template.structure;
  const sections = useMemo(() => getEditableSections(structure), [structure]);
  const [activeIndex, setActiveIndex] = useState(0);

  const defaultValues = useMemo<SyllabusDraftFormValues>(
    () => ({
      contents: normalizeDraftContents({
        contents: syllabi.contents,
        structure,
      }),
    }),
    [structure, syllabi.contents],
  );

  const form = useForm<SyllabusDraftFormValues>({
    defaultValues,
    mode: "onChange",
  });

  const watchedContents =
    (useWatch({
      control: form.control,
      name: "contents",
    }) as SyllabusContents | undefined) ?? defaultValues.contents;

  const progressBySection = useMemo(
    () =>
      Object.fromEntries(
        sections.map((section) => [
          section.id,
          getSectionProgress(section, watchedContents),
        ]),
      ),
    [sections, watchedContents],
  );

  const overallProgress = useMemo(() => {
    const totals = Object.values(progressBySection).reduce(
      (acc, progress) => ({
        completed: acc.completed + progress.completed,
        total: acc.total + progress.total,
      }),
      { completed: 0, total: 0 },
    );

    return totals.total === 0
      ? 0
      : Math.round((totals.completed / totals.total) * 100);
  }, [progressBySection]);

  const activeSection = sections[activeIndex] ?? sections[0];
  const activeProgress = activeSection
    ? progressBySection[activeSection.id]
    : undefined;

  useEffect(() => {
    setActiveIndex((current) =>
      sections.length === 0 ? 0 : Math.min(current, sections.length - 1),
    );
  }, [sections.length]);

  function navigateToSection(sectionId: string) {
    const nextIndex = sections.findIndex((section) => section.id === sectionId);
    if (nextIndex === -1) return;
    setActiveIndex(nextIndex);
  }

  function goToPreviousSection() {
    setActiveIndex((current) => Math.max(0, current - 1));
  }

  function goToNextSection() {
    setActiveIndex((current) => Math.min(sections.length - 1, current + 1));
  }

  async function handleSave(data: SyllabusDraftFormValues) {
    const result = await updateSyllabus(syllabi.id, data.contents);

    if (!result.ok) {
      toast.error(result.error ?? "Unable to save syllabus");
      return;
    }

    form.reset(data);
    toast.success("Syllabus saved successfully");
  }

  const structureSidebarNav = {
    sections,
    activeId: activeSection?.id ?? "",
    progressBySection,
    onNavigate: navigateToSection,
  };

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <DraftHeader
        sidebarContent={
          <SyllabusStructureSidebarContent {...structureSidebarNav} />
        }
        course={syllabi.course}
        academicYear={syllabi.academicYear}
        semester={syllabi.semester}
        yearLevel={syllabi.yearLevel}
        onSave={form.handleSubmit(handleSave)}
        isSaving={form.formState.isSubmitting}
        hasChanges={form.formState.isDirty}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden bg-muted/40">
        <SyllabusStructureSidebar {...structureSidebarNav} />

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="border-b bg-background px-4 py-3">
            <div className="mx-auto flex max-w-5xl flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
                    Section {activeIndex + 1} of {Math.max(1, sections.length)}
                  </p>
                  <h1 className="truncate text-xl font-semibold">
                    {activeSection?.label ?? "No editable sections"}
                  </h1>
                </div>
                {activeProgress ? (
                  <p className="text-sm text-muted-foreground">
                    {activeProgress.completed}/{activeProgress.total} fields
                    completed
                  </p>
                ) : null}
              </div>
              <Progress value={overallProgress} />
            </div>
          </div>

          <ScrollArea className="min-h-0 flex-1">
            <form
              onSubmit={form.handleSubmit(handleSave)}
              className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8"
            >
              {activeSection ? (
                <SyllabusSectionEditor
                  key={activeSection.id}
                  section={activeSection}
                  control={form.control}
                  setValue={form.setValue}
                />
              ) : (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No editable fields</EmptyTitle>
                    <EmptyDescription>
                      This template only contains locked fields. Nothing needs
                      instructor input on this draft.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </form>
          </ScrollArea>

          <div className="border-t bg-background px-4 py-3">
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={goToPreviousSection}
                disabled={activeIndex === 0 || sections.length === 0}
              >
                Previous
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={goToNextSection}
                  disabled={
                    sections.length === 0 || activeIndex >= sections.length - 1
                  }
                >
                  Next
                </Button>
                <Button
                  type="button"
                  onClick={form.handleSubmit(handleSave)}
                  disabled={form.formState.isSubmitting}
                >
                  {form.formState.isSubmitting ? "Saving..." : "Save Draft"}
                </Button>
              </div>
            </div>
          </div>
        </main>

        <AICopilotPanel activeSection={activeSection} />
      </div>
    </div>
  );
}
