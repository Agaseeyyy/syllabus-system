import {
	TemplateConfigurationSchema,
	TemplateStructureSchema,
} from '@syllabus-system/shared';
import { z } from 'zod';

export type TemplateStructure = z.infer<typeof TemplateStructureSchema>;

export type TemplateConfiguration = z.infer<typeof TemplateConfigurationSchema>;
