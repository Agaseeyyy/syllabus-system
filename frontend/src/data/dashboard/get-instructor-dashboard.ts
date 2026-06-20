import { colorFromStatus } from "@/app/instructors/(main)/dashboard/page";
import {
  SyllabiCard,
  Syllabus,
} from "@/app/instructors/(main)/dashboard/types";
import { API_BASE_URL } from "@/lib/contants";
import { toUiSyllabusStatus } from "@/lib/utils";
import { formatDistanceToNowStrict } from "date-fns";
import { headers } from "next/headers";
import { requireUser } from "../user/require-user";

export async function getInstructorDashboard() {
  await requireUser();
  try {
    const res = await fetch(`${API_BASE_URL}/v1/dashboard`, {
      cache: "no-store",
      headers: await headers(),
    });

    if (!res.ok)
      throw new Error(`Failed to fetch dashboard: ${res.statusText}`);

    const json = await res.json();

    const cards = json.map((item: Syllabus): SyllabiCard => {
      return {
        id: item.id,
        courseCode: item.courseCode,
        title: item.title,
        updatedAt: `Updated ${formatDistanceToNowStrict(new Date(item.updatedAt), { addSuffix: true })}`,
        completion: item.completionPercentage ?? 0,
        status: toUiSyllabusStatus(item.status),
        color: colorFromStatus(item.status),
      };
    });

    return cards;
  } catch (err) {
    console.error(err);
    throw err;
  }
}
