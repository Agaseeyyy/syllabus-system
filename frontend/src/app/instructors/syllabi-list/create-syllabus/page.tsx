import type { Metadata } from "next";
import { headers } from "next/headers";
import { CreateSyllabusWizard } from "./components/CreateSyllabusWizard";
import { getTemplates } from "../../(main)/template-library/action";
import { Template } from "../../(main)/template-library/type";

export const metadata: Metadata = {
  title: "Create Syllabus",
  description: "Create a new syllabus using templates uploaded",
};

export const dynamic = "force-dynamic";

type ApiCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  courseDescription?: string | null;
  classes: { type: string }[];
};

export default async function CreateSyllabusPage() {
  let courses = [];
  const { templates }: { templates: Template[] } = (await getTemplates()) || {
    templates: [],
  };

  try {
    const headersList = await headers();
    const cookieHeader = headersList.get("cookie") || "";
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/courses/instructor`,
      {
        cache: "no-store",
        headers: {
          Cookie: cookieHeader,
        },
      },
    );

    if (!res.ok) {
      throw new Error(`API Error: ${res.statusText}`);
    }

    const json = await res.json();
    courses = json.map((course: ApiCourse) => ({
      id: course.id,
      title: course.title,
      code: course.courseCode,
      units: course.units + " units",
      courseDescription: course.courseDescription ?? null,
      classes: course.classes
        .map((classItem: { type: string }) =>
          classItem.type.toLowerCase().replace(/^./, (m) => m.toUpperCase()),
        )
        .join("/"),
    }));
  } catch (error) {
    console.error(error);
  }

  return <CreateSyllabusWizard courses={courses} templates={templates} />;
}
