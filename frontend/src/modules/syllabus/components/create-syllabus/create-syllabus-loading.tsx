import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { CreateSyllabusWizard } from "./create-syllabus-wizard";

import type { Course } from "@/modules/syllabus/types/wizard";
import type { Template } from "@/shared/types/template";
import type { CurriculumOption } from "@/modules/syllabus/types/curriculum";
import type { RepositoryItem } from "@/modules/syllabus/components/repository-syllabus-list-item";

// Mock props exist only to give the real wizard representative content so
// phantom-ui has something to measure. `inert` neutralises the fallback: it can
// be seen but never clicked (Cancel, Next, the Import/Revise dialogs).
const mockCourses: Course[] = [
  { id: "loading-1", code: "CSEC 101", title: "Introduction to Computing", units: "3", classes: "BSIT 1A", locked: false },
  { id: "loading-2", code: "NSTPROF 1", title: "The Contemporary World", units: "3", classes: "BSIT 1B", locked: false },
  { id: "loading-3", code: "CCORE 102", title: "Mathematics in the Modern World", units: "3", classes: "BSIT 1C", locked: false },
];

const mockTemplates: Template[] = [
  { id: "loading-t1", name: "Standard Template", description: null, status: "active", path: "", createdAt: "", updatedAt: "", modifiedBy: "", programOutcomes: [] },
];

const mockCurricula: CurriculumOption[] = [];
const mockRepositoryItems: RepositoryItem[] = [];

export function CreateSyllabusLoading() {
  return (
    <PhantomSkeleton>
      <div inert>
        <CreateSyllabusWizard
          courses={mockCourses}
          templates={mockTemplates}
          repositoryItems={mockRepositoryItems}
          curricula={mockCurricula}
        />
      </div>
    </PhantomSkeleton>
  );
}
