import { ArchiveGrid } from "./components/ArchiveGrid";
import { ARCHIVE_ITEMS, ACADEMIC_YEARS, CATEGORIES, INSTRUCTORS } from "./data";

export default function RepositoryPage() {
  return (
    <div className="flex flex-col flex-1">
      <ArchiveGrid
        items={ARCHIVE_ITEMS}
        academicYears={ACADEMIC_YEARS}
        categories={CATEGORIES}
        instructors={INSTRUCTORS}
      />
    </div>
  );
}
