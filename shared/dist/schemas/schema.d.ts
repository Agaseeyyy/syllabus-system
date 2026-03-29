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
    structure: z.ZodOptional<z.ZodJSONSchema>;
}, z.core.$strip>;
declare const Syllabus: z.ZodObject<{
    academicYear: z.ZodString;
    semester: z.ZodEnum<{
        "1st Semester": "1st Semester";
        "2nd Semester": "2nd Semester";
    }>;
    yearLevel: z.ZodNumber;
    status: z.ZodOptional<z.ZodEnum<{
        PENDING: "PENDING";
        DRAFT: "DRAFT";
        REVISION: "REVISION";
        APPROVED: "APPROVED";
    }>>;
    archived: z.ZodOptional<z.ZodBoolean>;
    deprecated: z.ZodOptional<z.ZodBoolean>;
    contents: z.ZodOptional<z.ZodJSONSchema>;
    approvedAt: z.ZodOptional<z.ZodISODateTime>;
    approvedBy: z.ZodOptional<z.ZodString>;
    rejectedAt: z.ZodOptional<z.ZodISODateTime>;
    rejectedBy: z.ZodOptional<z.ZodString>;
    rejectionReason: z.ZodOptional<z.ZodString>;
    templateId: z.ZodString;
    courseId: z.ZodString;
    createdAt: z.ZodOptional<z.ZodISODateTime>;
    updatedAt: z.ZodOptional<z.ZodISODateTime>;
}, z.core.$strip>;

export { Syllabus, Template };
