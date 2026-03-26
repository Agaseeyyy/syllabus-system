// schemas/schema.ts
import { z } from "zod";
var Template = z.object({
  name: z.string().min(4, "Name must be at least 4 characters").max(100, "Name must be less than 100 characters"),
  description: z.string().optional(),
  status: z.enum(["active", "archived", "deprecated"]).optional(),
  path: z.string(),
  version: z.number().optional()
});

export {
  Template
};
