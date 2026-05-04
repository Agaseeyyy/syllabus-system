import {
  TemplateConfigurationSchema,
  TemplateStructureSchema,
} from "@syllabus-system/shared";
import { z } from "zod";

export type TemplateStructure = z.infer<typeof TemplateStructureSchema>;

export type TemplateConfiguration = z.infer<typeof TemplateConfigurationSchema>;

export type Template = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  path: string;
  createdAt: string;
  updatedAt: string;
  modifiedBy: string;
};

export interface TemplateField {
  name: string;
  locked?: boolean;
}

export interface TemplateLoop {
  name: string;
  fields?: TemplateField[];
}
