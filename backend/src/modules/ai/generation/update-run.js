"use strict";

// Authorized update run.
//
// The instructor's instruction decides which rows, cells, ranges or sections
// may change. All content shapes use the shared resolver to locate targets in the saved
// structure; that scope is frozen before replacement wording is generated.
// This module then asks the model for that delta only, with a strict
// schema that rejects anything else, and verifies the returned payload against
// the frozen authorization. Bounded retries: one initial attempt plus two
// repairs per group. A repair attempt may fix the payload, never widen the
// target — an attempt that still fails ends the run with an error and NO
// proposal, so nothing destructive can be applied.

const { AppError } = require("../../../shared/utils/AppError");
const { isAiEditableTemplateField } = require("@syllabus-system/shared");
const { editableLoops, lockedFieldNames, learningPlanColumnRoles } = require("../../templates");
const aiQueue = require("../queue");
const { withRetry } = require("../llm/retry");
const llmCall = require("../llm/llm-call");
const { describeAuthorization, sectionRoleOf } = require("./intent-resolver");
const proposalService = require("./proposal-service");
const deltaPrompts = require("./delta-prompts");
const { sectionUnchanged, weekNumberFrom } = require("./delta-validator");
const { applyGroupToContents } = require("./delta-merger");
const { buildContentDeltaTask, contentNodes } = require("./content-edit");
const { resolveEditScopes } = require("./edit-scope");
const { createDocumentContext } = require("./document-context");
const { createLookupBookTool, parseCatalogEntries, anchoredTopicTexts, MAX_BOOK_SEARCHES } = require("../references");
const { referenceGateTopicLines } = require("./reference-gate-topics");
const { createCitationLedger } = require("../references/citation-ledger");
const { referenceYearWindow } = require("./request-interpretation");
const {
  buildAppendDeltaSchema,
  buildAppendPrompt,
  buildAppendTextPrompt,
  buildReplaceRowDeltaSchema,
  buildReplaceRowPrompt,
  buildRowsDeltaSchema,
  buildSectionRewritePrompt,
  buildTextDeltaSchema,
  buildRubricCriterionDeltaSchema,
  buildRubricLevelDeltaSchema,
  buildReferencesDeltaSchema,
  buildReferencesPrompt,
  buildGroupRepairFeedback,
} = deltaPrompts;

const MAX_REPAIR_ATTEMPTS = 2;

// One provider call: queue-shaped, retry-laddered, schema-validated. Tests
// inject `deps.callModel` instead of reaching a live provider or catalog.
function defaultCallModel(args) {
  return aiQueue.enqueue({
    fn: () => withRetry(() => llmCall.generateOnce(args)),
  });
}

const DELTA_SYSTEM_PROMPT = [
  "You edit ONE section of an existing university syllabus.",
  "Answer with a single JSON object and nothing else: no prose, no code fences, no commentary.",
  "Return only the authorized delta. Existing rows, cells and sections are already saved; re-emitting them is a failed answer, not extra context.",
  "Facts already stated in the draft (numbers, weights, codes, weeks, names) are not yours to change unless the authorized target names them.",
  "Write plain text in table cells. Never invent institutions, instructors, dates, resources or policies outside the course context supplied.",
].join("\n");

function loopForSection(structure, locked, key) {
  return editableLoops(structure, locked).find((loop) => loop.name === key) ?? null;
}

/**
 * The payload contract for one authorized target: what schema the answer must
 * satisfy, what the model is asked for, and how the answer becomes group
 * changes. Authorization supplies every address; the model supplies wording
 * only.
 */
function buildDeltaTask({
  authorization,
  key,
  loop,
  baseValue,
  instruction,
  course,
  constraints,
  minimumAdditions,
  authorizationSummary,
}) {
  switch (authorization.mode) {
    case "content_ranges":
      return buildContentDeltaTask({ authorization, instruction, baseValue, course });
    case "content_table_rows":
      return {
        operation: "APPEND", unit: "criterion",
        zodSchema: buildRubricCriterionDeltaSchema(authorization.levelNames, { minimumAdditions: authorization.minimumAdditions }),
        prompt: deltaPrompts.buildDeltaPrompt({
          heading: "TASK: APPEND ROWS TO THE SELECTED TABLE ONLY",
          outputShape: JSON.stringify({ criteria: [{ criterionName: "new first-column value", descriptors: Object.fromEntries(authorization.levelNames.map(name => [name, "new cell text"])) }] }),
          hardRules: [`Return at least ${authorization.minimumAdditions} new rows. Copy descriptor keys exactly from the existing column headers.`, "Use the instructor's requested content, not a predefined assessment pattern. Return no existing cells or HTML."],
          instruction, existingValue: baseValue, course, constraints, authorizationSummary,
        }),
        changes: output => ({ criteria: output.criteria }),
      };
    case "content_table_columns":
      return {
        operation: "APPEND", unit: "level",
        zodSchema: buildRubricLevelDeltaSchema(authorization.criterionNames, { minimumAdditions: authorization.minimumAdditions }),
        prompt: deltaPrompts.buildDeltaPrompt({
          heading: "TASK: APPEND COLUMNS TO THE SELECTED TABLE ONLY",
          outputShape: JSON.stringify({ levels: [{ levelName: "new column header", levelDescriptors: Object.fromEntries(authorization.criterionNames.map(name => [name, "new cell text"])) }] }),
          hardRules: [`Return at least ${authorization.minimumAdditions} new columns. Copy descriptor keys exactly from the existing row labels.`, "Use the instructor's requested content, not a predefined rating scale. Return no existing cells or HTML."],
          instruction, existingValue: baseValue, course, constraints, authorizationSummary,
        }),
        changes: output => ({ levels: output.levels }),
      };
    case "append_rows": {
      if (!loop) return { error: `Section "${key}" has no AI-editable template fields.` };
      return {
        zodSchema: buildAppendDeltaSchema(loop, { minimumAdditions }),
        prompt: buildAppendPrompt({
          targetSection: key,
          loop,
          minimumAdditions,
          instruction,
          existingRows: baseValue,
          course,
          constraints,
          authorizationSummary,
        }),
        changes: (output) => output.newRows,
        ground: output => {
          const missing = (authorization.requiredValues ?? []).filter(required => !output.newRows.some(row => contentNodes(String(row[required.field] ?? "")).map(node => node.text).join("").trim() === required.value.trim()));
          return { changes: output.newRows, error: missing.length ? ["The proposed rows omitted an explicitly requested value. Preserve the requiredValues in the authorized scope."] : null };
        },
      };
    }
    case "append_text": {
      if (authorization.insertionNodeId) return {
        zodSchema: buildTextDeltaSchema("newText"),
        prompt: `Return only JSON {"newText":"one new plain-text list item"}. Do not return HTML or repeat an existing item.\n${JSON.stringify({ instruction, course, existingText: baseValue, insertionNodeId: authorization.insertionNodeId })}`,
        changes: output => output.newText,
      };
      return {
        zodSchema: buildTextDeltaSchema("newText"),
        prompt: buildAppendTextPrompt({
          targetSection: key,
          instruction,
          existingText: baseValue,
          course,
          constraints,
          authorizationSummary,
        }),
        changes: (output) => output.newText,
      };
    }
    case "append_references": {
      return {
        unit: "reference",
        // Grounding is not optional: entries the catalog never returned are
        // dropped, and a list with nothing verifiable left fails the run
        // rather than proposing unverifiable references.
        requiresTools: ["lookupBook"],
        zodSchema: buildReferencesDeltaSchema({
          minimumAdditions: authorization.minimumAdditions,
        }),
        prompt: buildReferencesPrompt({
          targetSection: key,
          minimumAdditions: authorization.minimumAdditions,
          instruction,
          existingText: baseValue,
          course,
          constraints,
          authorizationSummary,
        }),
        changes: (output) => ({ citations: output.citations }),
        ground: (output, toolTexts) => {
          const catalogCitations = new Set(parseCatalogEntries(toolTexts)
            .map((entry) => entry.citation).filter(Boolean));
          const grounded = output.citations.filter((citation) => catalogCitations.has(citation.trim()));
          const missing = output.citations.length - grounded.length;
          return {
            changes: { citations: grounded },
            error: grounded.length < (authorization.minimumAdditions ?? 1)
              ? [
                  `${grounded.length} of ${output.citations.length} citation(s) ground in the catalog results${missing > 0 ? `; ${missing} were dropped as unreturned` : ""}. At least ${authorization.minimumAdditions} verifiable reference(s) are required — cite only books lookupBook returned.`,
                ]
              : null,
          };
        },
      };
    }
    case "replace_row": {
      if (!loop) return { error: `Section "${key}" has no AI-editable template fields.` };
      return {
        targetRowIndex: authorization.rowIndex,
        zodSchema: buildReplaceRowDeltaSchema({ ...loop, fields: loop.fields.filter(field => authorization.fields.includes(field.name)) }),
        prompt: buildReplaceRowPrompt({
          targetSection: key,
          rowIndex: authorization.rowIndex,
          loop,
          instruction,
          existingRow: baseValue?.[authorization.rowIndex] ?? null,
          course,
          constraints,
          authorizationSummary,
        }),
        changes: (output) => ({ replacement: output.row }),
      };
    }
    case "delete_row": {
      // Removing an identified row needs no wording from the model: the
      // instruction already authorized it exactly. Zero provider calls.
      return { deterministic: true, changes: { rowIndex: authorization.rowIndex } };
    }
    case "section_rows": {
      if (!loop) return { error: `Section "${key}" has no AI-editable template fields.` };
      return {
        zodSchema: buildRowsDeltaSchema(loop, { minimumAdditions: 1 }),
        prompt: buildSectionRewritePrompt({
          targetSection: key,
          loop,
          instruction,
          existingValue: baseValue,
          course,
          constraints,
          authorizationSummary,
        }),
        changes: (output) => output.rows,
      };
    }
    default:
      return { error: `No update contract is defined for the authorized target "${authorization.mode}".` };
  }
}

function errorMessages(error) {
  if (!error) return ["Unknown generation error."];
  if (Array.isArray(error.issues)) {
    return error.issues.map((issue) =>
      [issue.path?.length ? issue.path.join(".") : null, issue.message]
        .filter(Boolean)
        .join(" — "),
    );
  }
  return [String(error.message ?? error)];
}

/**
 * Run every authorized group of one instruction.
 * @returns {Promise<{groups: Array<object>, authorizationSummaries: string[]}>}
 * @throws {AppError} 422 with requiresClarification when the target is
 *   ambiguous, 422 when a group exhausts its bounded attempts.
 */
async function runAuthorizedUpdate({
  instruction,
  targetSection,
  includeKeys,
  currentContents = {},
  structure,
  course = {},
  curriculumContext = {},
  lockedFields = {},
  llmModel = null,
  minimumAdditions = 1,
  operationVersion = 2,
  signal,
  onEvent = null,
  deps = null,
  // Shared across both engines of one run; a caller without one still gets a private ledger.
  citationLedger = deps?.citationLedger ?? createCitationLedger(),
  catalogEvidence,
  priorityBooks = [],
  exclusiveBooks = false,
  requestedConcepts = [],
}) {
  const callModel = deps?.callModel ?? defaultCallModel;
  const locked = lockedFieldNames({ lockedFields });
  const keys = (Array.isArray(includeKeys) && includeKeys.length > 0 ? includeKeys : [targetSection])
    .filter(Boolean);

  if (operationVersion === 3) {
    for (const loop of structure.loops ?? []) {
      const pinnedRows = lockedFields[loop.name];
      if (!Array.isArray(pinnedRows) || !pinnedRows.length || loop.locked || loop.aiConfig?.enabled === false) continue;
      const editable = new Set((loop.fields ?? []).filter(field => isAiEditableTemplateField(field, loop)).map(field => field.name));
      const managed = new Set((loop.fields ?? []).filter(field => !isAiEditableTemplateField(field, loop)).map(field => field.name));
      // A partial managed-value snapshot pins columns, not the whole table.
      // Full snapshots containing authored fields remain locked.
      if (editable.size && pinnedRows.every(row => row && typeof row === "object" && !Array.isArray(row) && Object.keys(row).every(field => managed.has(field)))) locked.delete(loop.name);
    }
    const executeModel = deps?.callModel ?? (args => aiQueue.enqueue({ signal, fn: () => llmCall.generateOnce({ ...args, signal }) }));
    return require("./operation-run").runOperationUpdate({ instruction, keys, currentContents, structure, locked, course, curriculumContext, callModel: executeModel,
      contextCallModel: deps?.callModel ?? llmCall.generateOnce, llmModel, onEvent, signal, citationLedger, catalogEvidence, priorityBooks, exclusiveBooks, requestedConcepts });
  }

  // One shape-based resolver freezes targets before replacement generation.
  const scopes = await resolveEditScopes({ instruction, keys, currentContents, structure, locked, course, callModel, llmModel });
  const tasks = [];
  for (const { key, authorization, operation, loop } of scopes) {
    const baseValue = currentContents?.[key];
    const authorizationSummary = describeAuthorization(authorization);
    if (sectionRoleOf(key, structure) === "learning_plan" && ["append_rows", "section_rows"].includes(authorization.mode) && !learningPlanColumnRoles(loop).weekField) {
      const error = new AppError(`The Learning Plan has no identifiable week column. Map its week or duration field before generating activities.`, 422);
      error.requiresClarification = true;
      throw error;
    }
    const constraints = proposalService.deriveSectionConstraints({
      targetSection: key,
      curriculumContext,
      currentContents,
      structure,
    });
    const weekField = loop && learningPlanColumnRoles(loop).weekField;
    const outsideTerm = operation === "APPEND" && weekField && (authorization.requiredValues ?? []).find(value => value.field === weekField && weekNumberFrom(value.value) > constraints.termWeeks);
    if (outsideTerm) throw new AppError(`The requested week exceeds the configured term length of ${constraints.termWeeks} weeks. No rows were added.`, 422);
    const task = buildDeltaTask({
      authorization,
      operation,
      key,
      loop,
      baseValue,
      instruction,
      course,
      constraints,
      minimumAdditions: authorization.minimumAdditions ?? minimumAdditions,
      authorizationSummary,
    });
    if (task.error) throw new AppError(task.error, 400);
    task.operation = operation;
    tasks.push({ key, baseValue, authorization, authorizationSummary, constraints, task });
  }

  // 2. Fill each authorized target, bounded: initial attempt + MAX_REPAIR_ATTEMPTS.
  const { resolveCitationRequest } = require("../references/citation-policy");
  const citationRequest = tasks.some(({ authorization, task }) => authorization.mode === "append_references" || task.requiresTools)
    ? deps?.citationRequest ?? await resolveCitationRequest(instruction, callModel) : null;
  // §77 D: anchored, resolved week topic lines for the catalog subject gate.
  // Shared with ai.service.js and operation-run.js; no threshold is lowered.
  const gateTopicLines = await referenceGateTopicLines(currentContents, structure, course);
  const groups = [];
  let workingContents = structuredClone(currentContents);
  const contextReadKeys = new Set();
  for (let index = 0; index < tasks.length; index += 1) {
    const { key, authorization, authorizationSummary, constraints, task } = tasks[index];
    const operation = task.operation;
    const id = `group_${index + 1}`;
    if (authorization.mode === "append_references") {
      const subject = {
        title: course.title ?? null,
        code: course.courseCode ?? null,
        description: course.description ?? null,
        topicLines: gateTopicLines,
      };
      const lookup = deps?.lookupBook ?? createLookupBookTool({ count: 0 }, subject, { yearFloor: referenceYearWindow(instruction), citationPolicy: citationRequest }).execute;
      const topics = proposalService.dependencySectionsFor(key, structure)
        .filter((section) => sectionRoleOf(section, structure) === "learning_plan")
        .flatMap((section) => {
          const topicField = learningPlanColumnRoles(loopForSection(structure, locked, section)).topicField;
          return topicField && Array.isArray(workingContents[section])
            ? workingContents[section].map((row) => row[topicField]) : [];
        });
      const queries = await anchoredTopicTexts(topics, subject);
      if (!queries.length && subject.title) queries.push(subject.title);
      const catalog = new Map();
      const floor = authorization.minimumAdditions ?? 1;
      for (const query of [...new Set(queries)].slice(0, MAX_BOOK_SEARCHES)) {
        const result = await lookup({ query: query.slice(0, 200) });
        for (const entry of parseCatalogEntries([result])) {
          if (entry.refId && entry.citation && !String(currentContents[key]).includes(entry.citation) && citationLedger?.claimed([entry.citation]).length === 0) {
            catalog.set(entry.refId, entry.citation);
          }
        }
        if (new Set(catalog.values()).size >= floor) break;
      }
      if (new Set(catalog.values()).size < floor) {
        throw new AppError(`The catalog returned fewer than ${floor} new verified references for this course. No references were added.`, 422);
      }
      task.requiresTools = null;
      task.zodSchema = buildReferencesDeltaSchema({ minimumAdditions: floor, refIds: true });
      task.prompt = buildReferencesPrompt({
        targetSection: key, minimumAdditions: floor, instruction,
        existingText: currentContents[key], course, constraints, authorizationSummary,
        catalogEntries: [...catalog].map(([refId, citation]) => ({ refId, citation })),
      });
      task.ground = (output) => {
        const citations = [...new Set(output.refIds.map((refId) => catalog.get(refId)).filter(Boolean))];
        // Claimed for the whole run, so a later bulk reference list cannot hand
        // the instructor the same source twice.
        output.refIds.forEach(refId => citationLedger?.claim({ refId, citation: catalog.get(refId) }));
        return { changes: { citations }, error: citations.length < floor ? [`Select at least ${floor} unique server-verified RefIds.`] : null };
      };
    }

    if (task.deterministic) {
      groups.push({
        id,
        operation: task.operation,
        targetSection: key,
        targetRowIndex: task.targetRowIndex,
        authorization,
        authorizationSummary,
        constraints,
        changes: task.changes,
      });
      workingContents = applyGroupToContents({ contents: workingContents, group: groups.at(-1), structure }).updatedContents;
      continue;
    }

    const schemaOptions = {
      mode: "delta",
      targetSection: key,
      lockedFields,
      noCoercion: true,
    };
    let feedback = "";
    let lastErrors = [];
    const documentContext = createDocumentContext({ contents: workingContents, structure, course, curriculumContext, callModel: deps?.callModel ?? llmCall.generateChunkWithRetry, llmModel, signal });

    for (let attempt = 0; attempt <= MAX_REPAIR_ATTEMPTS; attempt += 1) {
      let output;
      const toolTexts = [];
      try {
        output = await callModel({
          llmModel,
          systemPrompt: DELTA_SYSTEM_PROMPT,
          syllabusPrompt: task.prompt + documentContext.prompt + feedback,
          zodSchema: task.zodSchema,
          structure,
          schemaOptions,
          useThinking: authorization.mode === "content_ranges",
          tools: { ...documentContext.tools, ...(task.requiresTools ? {
            lookupBook: createLookupBookTool({ count: 0 }, {
              title: course?.title ?? null,
              code: course?.courseCode ?? null,
              description: course?.description ?? null,
              topicLines: gateTopicLines,
            }, { yearFloor: referenceYearWindow(instruction), citationPolicy: citationRequest }),
          } : {}) },
          toolCollector: toolTexts,
        });
        output = task.zodSchema.parse(output);
      } catch (error) {
        lastErrors = errorMessages(error);
        if (attempt < MAX_REPAIR_ATTEMPTS) {
          onEvent?.(
            "repair",
            `${key}: output rejected on attempt ${attempt + 1}, retrying the same authorized target (${lastErrors.join(" ")}).`,
          );
          feedback = buildGroupRepairFeedback({
            errors: lastErrors,
            authorizationSummary,
            minimumAdditions,
          });
          continue;
        }
        break;
      }

      const grounded = task.ground?.(output, toolTexts);
      const group = {
        id,
        operation: task.operation,
        targetSection: key,
        targetRowIndex: task.targetRowIndex ?? authorization.rowIndex,
        minimumAdditions: task.unit || authorization.mode === "append_rows" ? authorization.minimumAdditions : undefined,
        authorization,
        authorizationSummary,
        constraints,
        changes: grounded?.changes ?? task.changes(output),
        metadata: { ...(citationRequest ? { citationRequest } : {}), contextReadKeys: [...new Set([...contextReadKeys, ...documentContext.readKeys])] },
      };

      const check = proposalService.validateProposal(
        { requiresClarification: false, groups: [group] },
        currentContents,
        { structure },
      );
      if (check.valid && structure) {
        try {
          // Validate only the changed section against the fixed course scope.
          // Normalization is deferred to apply; it must not widen model edits.
          documentContext.validate({ [key]: check.candidateContents[key] });
        } catch (error) {
          check.valid = false;
          check.errors.push(error.message);
        }
      }
      const candidate = check.candidateContents?.[key];
      const unchanged = sectionUnchanged(candidate, currentContents[key]);
      if (check.valid && operation === "REGENERATE" && unchanged) {
        check.valid = false;
        check.errors.push("The generated section is unchanged. No new version was created.");
      }
      if (check.valid && !grounded?.error) {
        groups.push(group);
        workingContents = { ...workingContents, [key]: candidate };
        for (const readKey of documentContext.readKeys) contextReadKeys.add(readKey);
        lastErrors = [];
        break;
      }

      lastErrors = [...check.errors, ...(grounded?.error ?? [])];
      if (attempt < MAX_REPAIR_ATTEMPTS && !(operation === "REGENERATE" && attempt >= 1 && lastErrors.some((error) => error.includes("unchanged")))) {
        onEvent?.(
          "repair",
          `${key}: the payload broke the authorized scope on attempt ${attempt + 1}, retrying the same target (${lastErrors.join(" ")}).`,
        );
        feedback = buildGroupRepairFeedback({
          errors: lastErrors,
          authorizationSummary,
          minimumAdditions,
        });
        continue;
      }
      break;
    }

    if (lastErrors.length > 0) {
      onEvent?.(
        "validation_failed",
        `${key}: update rejected after ${MAX_REPAIR_ATTEMPTS + 1} attempt(s) on the authorized target only.`,
      );
      throw new AppError(
        `The AI could not produce the authorized change for "${key}" within the bounded repair attempts: ${lastErrors.join(" ")}`,
        422,
      );
    }
  }

  return {
    groups,
    authorizationSummaries: tasks.map((t) => t.authorizationSummary),
  };
}

module.exports = {
  MAX_REPAIR_ATTEMPTS,
  DELTA_SYSTEM_PROMPT,
  buildDeltaTask,
  runAuthorizedUpdate,
};
