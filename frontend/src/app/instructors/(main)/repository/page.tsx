import { z } from "zod";
import { ArchiveGrid } from "./components/ArchiveGrid";

export const dynamic = "force-dynamic";

const repositoryItemSchema = z.object({
  id: z.string(),
  courses: z.object({
    courseCode: z.string(),
    title: z.string(),
  }),
  semester: z.string(),
  status: z.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]),
  archived: z.boolean().nullable(),
  deprecated: z.boolean().nullable(),
  instructors: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        image: z.string().nullable().optional(),
      }),
    )
    .optional()
    .default([]),
  programs: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
    }),
  ),
});

const repositorySchema = z.array(repositoryItemSchema);
export type RepositoryItem = z.infer<typeof repositoryItemSchema>;

function getInitials(name?: string) {
  if (!name) return "NA";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export default async function RepositoryPage() {
  let repository: RepositoryItem[] = [];

  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/repository`,
      {
        cache: "no-store",
      },
    );

    if (!res.ok) throw new Error(`API error ${res.status}`);

    const json = await res.json();
    const parsed = repositorySchema.safeParse(json);

    if (!parsed.success) {
      console.error(
        "Repository payload validation failed:",
        parsed.error.flatten(),
      );
    } else {
      repository = parsed.data;
    }
  } catch (err) {
    console.error(err);
  }

  const academicYears = [
    "All Years",
    ...Array.from(
      new Set(
        repository
          .map((r) => r.semester.match(/\d{4}-\d{4}/)?.[0])
          .filter(Boolean) as string[],
      ),
    ),
  ];

  const categories = [
    "All Categories",
    ...Array.from(
      new Set(repository.flatMap((r) => r.programs.map((p) => p.name))),
    ),
  ];

  const instructors = [
    "All Instructors",
    ...Array.from(
      new Set(
        repository.flatMap((r) =>
          r.instructors.map((i) => getInitials(i.name)),
        ),
      ),
    ),
  ];

  return (
    <div className="flex flex-col flex-1">
      <ArchiveGrid
        items={repository}
        academicYears={academicYears}
        categories={categories}
        instructors={instructors}
      />
    </div>
  );
}
