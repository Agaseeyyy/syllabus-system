import { z } from 'zod';

declare const Template: z.ZodObject<{
    id: z.ZodOptional<z.ZodString>;
    name: z.ZodString;
    description: z.ZodOptional<z.ZodString>;
    status: z.ZodOptional<z.ZodEnum<{
        active: "active";
        archived: "archived";
        deprecated: "deprecated";
    }>>;
    path: z.ZodOptional<z.ZodString>;
    version: z.ZodOptional<z.ZodNumber>;
    structure: z.ZodOptional<z.ZodJSONSchema>;
    lockedFields: z.ZodOptional<z.ZodJSONSchema>;
    createdAt: z.ZodOptional<z.ZodISODateTime>;
    updatedAt: z.ZodOptional<z.ZodISODateTime>;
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
    selectedProgramOutcomes: z.ZodOptional<z.ZodJSONSchema>;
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
declare const TemplateStructureSchema: z.ZodObject<{
    variables: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        locked: z.ZodBoolean;
    }, z.core.$strip>>;
    loops: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        fields: z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            locked: z.ZodBoolean;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
declare const LockedFieldValueSchema: z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodRecord<z.ZodString, z.ZodString>>]>;
declare const LockedFieldsRecordSchema: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodRecord<z.ZodString, z.ZodString>>]>>;
declare const TemplateConfigurationSchema: z.ZodObject<{
    structure: z.ZodObject<{
        variables: z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            locked: z.ZodBoolean;
        }, z.core.$strip>>;
        loops: z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            fields: z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                locked: z.ZodBoolean;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
    }, z.core.$strip>;
    lockedFields: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodRecord<z.ZodString, z.ZodString>>]>>;
}, z.core.$strip>;
/** Form payload for instructor course create/edit (server parses FormData into this shape). */
declare const InstructorCourseFormSchema: z.ZodObject<{
    courseCode: z.ZodString;
    title: z.ZodString;
    units: z.ZodCoercedNumber<unknown>;
    programId: z.ZodString;
    prerequisites: z.ZodOptional<z.ZodString>;
    courseDescription: z.ZodOptional<z.ZodString>;
    lectureHours: z.ZodNumber;
    labHours: z.ZodNumber;
    onlineHours: z.ZodNumber;
}, z.core.$strip>;
type InstructorCourseFormValues = z.infer<typeof InstructorCourseFormSchema>;
declare function classesFromInstructorCourseForm(data: InstructorCourseFormValues): {
    type: string;
    hours: number;
}[];

export { InstructorCourseFormSchema, type InstructorCourseFormValues, LockedFieldValueSchema, LockedFieldsRecordSchema, Syllabus, Template, TemplateConfigurationSchema, TemplateStructureSchema, classesFromInstructorCourseForm };
