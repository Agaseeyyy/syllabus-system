import { z } from 'zod';

/** Form payload for instructor course create/edit (server parses FormData into this shape). */
declare const InstructorCourseFormSchema: z.ZodObject<{
    courseCode: z.ZodString;
    title: z.ZodString;
    units: z.ZodCoercedNumber<unknown>;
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

declare const Syllabus: z.ZodObject<{
    academicYear: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
    semester: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
    yearLevel: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodNumber>>>;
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
    curriculumId: z.ZodString;
    creatorId: z.ZodOptional<z.ZodString>;
    createdAt: z.ZodOptional<z.ZodISODateTime>;
    updatedAt: z.ZodOptional<z.ZodISODateTime>;
}, z.core.$strip>;

declare const DocxAnalysisSectionSchema: z.ZodObject<{
    type: z.ZodEnum<{
        heading: "heading";
        table: "table";
        paragraph: "paragraph";
    }>;
    text: z.ZodOptional<z.ZodString>;
    level: z.ZodOptional<z.ZodNumber>;
    style: z.ZodOptional<z.ZodString>;
    rows: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    headerTexts: z.ZodOptional<z.ZodArray<z.ZodString>>;
    cellPreview: z.ZodOptional<z.ZodArray<z.ZodArray<z.ZodString>>>;
    repeatable: z.ZodOptional<z.ZodBoolean>;
    position: z.ZodNumber;
}, z.core.$strip>;
declare const DocxAnalysisSchema: z.ZodObject<{
    sections: z.ZodArray<z.ZodObject<{
        type: z.ZodEnum<{
            heading: "heading";
            table: "table";
            paragraph: "paragraph";
        }>;
        text: z.ZodOptional<z.ZodString>;
        level: z.ZodOptional<z.ZodNumber>;
        style: z.ZodOptional<z.ZodString>;
        rows: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        headerTexts: z.ZodOptional<z.ZodArray<z.ZodString>>;
        cellPreview: z.ZodOptional<z.ZodArray<z.ZodArray<z.ZodString>>>;
        repeatable: z.ZodOptional<z.ZodBoolean>;
        position: z.ZodNumber;
    }, z.core.$strip>>;
}, z.core.$strip>;
declare const SuggestedVariableSchema: z.ZodObject<{
    name: z.ZodString;
    label: z.ZodOptional<z.ZodString>;
    locked: z.ZodBoolean;
    binding: z.ZodOptional<z.ZodString>;
    confidence: z.ZodOptional<z.ZodNumber>;
    defaultOnly: z.ZodOptional<z.ZodBoolean>;
    source: z.ZodOptional<z.ZodObject<{
        blockId: z.ZodString;
        rowIndex: z.ZodOptional<z.ZodNumber>;
        cellIndex: z.ZodOptional<z.ZodNumber>;
        clusterIndex: z.ZodOptional<z.ZodNumber>;
        clusterEndIndex: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strip>>;
    reason: z.ZodString;
}, z.core.$strip>;
declare const SuggestedLoopFieldSchema: z.ZodObject<{
    name: z.ZodString;
    label: z.ZodOptional<z.ZodString>;
    cellIndex: z.ZodOptional<z.ZodNumber>;
    locked: z.ZodOptional<z.ZodBoolean>;
    binding: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
declare const SuggestedLoopSchema: z.ZodType<any>;
declare const SuggestedLockedFieldSchema: z.ZodObject<{
    name: z.ZodString;
    value: z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodRecord<z.ZodString, z.ZodString>>]>;
}, z.core.$strip>;
declare const TemplateClassificationSchema: z.ZodObject<{
    variables: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        label: z.ZodOptional<z.ZodString>;
        locked: z.ZodBoolean;
        binding: z.ZodOptional<z.ZodString>;
        confidence: z.ZodOptional<z.ZodNumber>;
        defaultOnly: z.ZodOptional<z.ZodBoolean>;
        source: z.ZodOptional<z.ZodObject<{
            blockId: z.ZodString;
            rowIndex: z.ZodOptional<z.ZodNumber>;
            cellIndex: z.ZodOptional<z.ZodNumber>;
            clusterIndex: z.ZodOptional<z.ZodNumber>;
            clusterEndIndex: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strip>>;
        reason: z.ZodString;
    }, z.core.$strip>>;
    loops: z.ZodArray<z.ZodType<any, unknown, z.core.$ZodTypeInternals<any, unknown>>>;
    lockedFields: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        value: z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodRecord<z.ZodString, z.ZodString>>]>;
    }, z.core.$strip>>;
    removeBlocks: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
type DocxAnalysis = z.infer<typeof DocxAnalysisSchema>;
type TemplateClassification = z.infer<typeof TemplateClassificationSchema>;

declare const AiConfigSchema: z.ZodObject<{
    enabled: z.ZodOptional<z.ZodBoolean>;
    promptHint: z.ZodOptional<z.ZodString>;
    dependsOn: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
declare const Template: z.ZodObject<{
    id: z.ZodOptional<z.ZodString>;
    name: z.ZodString;
    description: z.ZodOptional<z.ZodString>;
    status: z.ZodOptional<z.ZodEnum<{
        archived: "archived";
        deprecated: "deprecated";
        active: "active";
    }>>;
    path: z.ZodOptional<z.ZodString>;
    originalPath: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    version: z.ZodOptional<z.ZodNumber>;
    structure: z.ZodOptional<z.ZodJSONSchema>;
    lockedFields: z.ZodOptional<z.ZodJSONSchema>;
    createdAt: z.ZodOptional<z.ZodISODateTime>;
    updatedAt: z.ZodOptional<z.ZodISODateTime>;
}, z.core.$strip>;
declare const TemplateStructureSchema: z.ZodObject<{
    variables: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        label: z.ZodOptional<z.ZodString>;
        locked: z.ZodBoolean;
        binding: z.ZodOptional<z.ZodString>;
        source: z.ZodOptional<z.ZodUnknown>;
        defaultOnly: z.ZodOptional<z.ZodBoolean>;
        richText: z.ZodOptional<z.ZodBoolean>;
        exampleContent: z.ZodOptional<z.ZodString>;
        aiConfig: z.ZodOptional<z.ZodObject<{
            enabled: z.ZodOptional<z.ZodBoolean>;
            promptHint: z.ZodOptional<z.ZodString>;
            dependsOn: z.ZodOptional<z.ZodArray<z.ZodString>>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    loops: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        label: z.ZodOptional<z.ZodString>;
        binding: z.ZodOptional<z.ZodString>;
        minRows: z.ZodOptional<z.ZodNumber>;
        maxRows: z.ZodOptional<z.ZodNumber>;
        source: z.ZodOptional<z.ZodUnknown>;
        defaultOnly: z.ZodOptional<z.ZodBoolean>;
        rendering: z.ZodOptional<z.ZodObject<{
            rowMode: z.ZodOptional<z.ZodEnum<{
                repeat: "repeat";
                single: "single";
            }>>;
            styleRowIndices: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
        }, z.core.$strip>>;
        protectedColIndices: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
        geometry: z.ZodOptional<z.ZodUnknown>;
        exampleRows: z.ZodOptional<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodString>>>;
        fields: z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            label: z.ZodOptional<z.ZodString>;
            locked: z.ZodBoolean;
            binding: z.ZodOptional<z.ZodString>;
            cellIndex: z.ZodOptional<z.ZodNumber>;
            richText: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strip>>;
        aiConfig: z.ZodOptional<z.ZodObject<{
            enabled: z.ZodOptional<z.ZodBoolean>;
            promptHint: z.ZodOptional<z.ZodString>;
            dependsOn: z.ZodOptional<z.ZodArray<z.ZodString>>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    sections: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodOptional<z.ZodString>;
        kind: z.ZodOptional<z.ZodString>;
        aiConfig: z.ZodOptional<z.ZodObject<{
            enabled: z.ZodOptional<z.ZodBoolean>;
            promptHint: z.ZodOptional<z.ZodString>;
            dependsOn: z.ZodOptional<z.ZodArray<z.ZodString>>;
        }, z.core.$strip>>;
    }, z.core.$strip>>>;
    sectionOrder: z.ZodOptional<z.ZodArray<z.ZodString>>;
    removeBlocks: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
declare const LockedFieldValueSchema: z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodType<unknown, unknown, z.core.$ZodTypeInternals<unknown, unknown>>>]>;
declare const LockedFieldsRecordSchema: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodType<unknown, unknown, z.core.$ZodTypeInternals<unknown, unknown>>>]>>;
declare const TemplateConfigurationSchema: z.ZodObject<{
    structure: z.ZodObject<{
        variables: z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            label: z.ZodOptional<z.ZodString>;
            locked: z.ZodBoolean;
            binding: z.ZodOptional<z.ZodString>;
            source: z.ZodOptional<z.ZodUnknown>;
            defaultOnly: z.ZodOptional<z.ZodBoolean>;
            richText: z.ZodOptional<z.ZodBoolean>;
            exampleContent: z.ZodOptional<z.ZodString>;
            aiConfig: z.ZodOptional<z.ZodObject<{
                enabled: z.ZodOptional<z.ZodBoolean>;
                promptHint: z.ZodOptional<z.ZodString>;
                dependsOn: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
        loops: z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            label: z.ZodOptional<z.ZodString>;
            binding: z.ZodOptional<z.ZodString>;
            minRows: z.ZodOptional<z.ZodNumber>;
            maxRows: z.ZodOptional<z.ZodNumber>;
            source: z.ZodOptional<z.ZodUnknown>;
            defaultOnly: z.ZodOptional<z.ZodBoolean>;
            rendering: z.ZodOptional<z.ZodObject<{
                rowMode: z.ZodOptional<z.ZodEnum<{
                    repeat: "repeat";
                    single: "single";
                }>>;
                styleRowIndices: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
            }, z.core.$strip>>;
            protectedColIndices: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
            geometry: z.ZodOptional<z.ZodUnknown>;
            exampleRows: z.ZodOptional<z.ZodArray<z.ZodRecord<z.ZodString, z.ZodString>>>;
            fields: z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                label: z.ZodOptional<z.ZodString>;
                locked: z.ZodBoolean;
                binding: z.ZodOptional<z.ZodString>;
                cellIndex: z.ZodOptional<z.ZodNumber>;
                richText: z.ZodOptional<z.ZodBoolean>;
            }, z.core.$strip>>;
            aiConfig: z.ZodOptional<z.ZodObject<{
                enabled: z.ZodOptional<z.ZodBoolean>;
                promptHint: z.ZodOptional<z.ZodString>;
                dependsOn: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
        sections: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            label: z.ZodOptional<z.ZodString>;
            kind: z.ZodOptional<z.ZodString>;
            aiConfig: z.ZodOptional<z.ZodObject<{
                enabled: z.ZodOptional<z.ZodBoolean>;
                promptHint: z.ZodOptional<z.ZodString>;
                dependsOn: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strip>>;
        }, z.core.$strip>>>;
        sectionOrder: z.ZodOptional<z.ZodArray<z.ZodString>>;
        removeBlocks: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strip>;
    lockedFields: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodType<unknown, unknown, z.core.$ZodTypeInternals<unknown, unknown>>>]>>;
}, z.core.$strip>;

export { AiConfigSchema, type DocxAnalysis, DocxAnalysisSchema, DocxAnalysisSectionSchema, InstructorCourseFormSchema, type InstructorCourseFormValues, LockedFieldValueSchema, LockedFieldsRecordSchema, SuggestedLockedFieldSchema, SuggestedLoopFieldSchema, SuggestedLoopSchema, SuggestedVariableSchema, Syllabus, Template, type TemplateClassification, TemplateClassificationSchema, TemplateConfigurationSchema, TemplateStructureSchema, classesFromInstructorCourseForm };
