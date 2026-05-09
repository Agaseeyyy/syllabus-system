"use server";

import { API_BASE_URL } from "@/lib/contants";
import {
  transformContentsToBlocks,
  transformStructureToSidebar,
} from "@/utils/syllabus.utils";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

export async function fetchSyllabi({
  id,
}: {
  id: string;
}): Promise<Record<string, unknown>> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}`, {
      headers: await headers(),
    });
    if (!res.ok) {
      throw new Error(`API Error: ${res.statusText}`);
    }

    const json = await res.json();

    const sidebar = transformStructureToSidebar({
      structure: json.template.structure,
    });
    const blocks = transformContentsToBlocks({
      contents: json.contents,
      structure: json.template.structure,
    });

    const syllabi = {
      id: json.id,
      status: json.status,
      contents: blocks,
      rawContents: json.contents,
      course: json.courses,
      contentsSidebar: sidebar,
    };

    return syllabi;
  } catch (error) {
    console.error(error);
    const syllabi = {
      contents: {},
      rawContents: {},
      contentsSidebar: [],
      course: { courseCode: "—", title: "Syllabus" },
    };
    return syllabi;
  }
}

export async function updateSyllabus(
  id: string,
  prevState: unknown,
  formData: FormData,
): Promise<void> {
  const contentsStr = formData.get("contents") as string;

  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({ contents: JSON.parse(contentsStr) }),
    });

    if (!res.ok) {
      throw new Error(`API Error: ${res.statusText}`);
    }
  } catch (error) {
    console.error(error);
  }
}

export async function deleteSyllabus(ids: string[]): Promise<void> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(ids),
    });

    if (!res.ok) {
      throw new Error(`API Error: ${res.statusText}`);
    }
  } catch (error) {
    console.error(error);
  }

  revalidatePath("/instructor/syllabi-list");
}
