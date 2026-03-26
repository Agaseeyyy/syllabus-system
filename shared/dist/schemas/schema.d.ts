import { z } from 'zod';

declare const Template: z.ZodObject<{
    name: z.ZodString;
    description: z.ZodOptional<z.ZodString>;
    status: z.ZodOptional<z.ZodEnum<{
        active: "active";
        archived: "archived";
        deprecated: "deprecated";
    }>>;
    path: z.ZodString;
    version: z.ZodOptional<z.ZodNumber>;
}, z.core.$strip>;

export { Template };
