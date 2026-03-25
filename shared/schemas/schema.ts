import { z } from "zod";

export const dashboardItemSchema = z.object({
  id: z.string(),
  status: z.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]),
  updatedAt: z.string(),
  courses: z.object({
    courseCode: z.string(),
    title: z.string(),
  }),
});
