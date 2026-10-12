"use strict";

// Authorized update run.
//
// The instructor's instruction decides which rows, cells, ranges or sections
// may change. Rich-text rubrics use the LLM to locate targets in the saved
// structure; that scope is frozen before replacement wording is generated.
// This module then asks the model for that delta only, with a strict
// schema that rejects anything else, and verifies the returned payload against
// the frozen authorization. Bounded retries: one initial attempt plus two
// repairs per group. A repair attempt may fix the payload, never widen the
// target — an attempt that still fails ends the run with an error and NO
// proposal, so nothing destructive can be applied.

const { AppError } = require("../../../shared/utils/AppError");
const { editableLoops, lockedFieldNames, learningPlanColumnRoles } = require("../../templates");
const aiQueue = require("../queue");
const { withRetry } = require("../llm/retry");
const llmCall = require("../llm/llm-call");
const { deriveAuthorization, describeAuthorization, sectionRoleOf } = require("./intent-resolver");
const proposalService = require("./proposal-service");
const deltaPrompts = require("./delta-prompts");
const { deepEquals } = require("./delta-validator");
const { resolveRichtextAuthorization, buildRichtextDeltaTask } = require("./richtext-edit");
const { createLookupBookTool, parseCatalogEntries, anchoredTopicTexts, MAX_BOOK_SEARCHES } = require("../references");
const {
  buildAppendDeltaSchema,
  buildAppendPrompt,
  buildAppendTextPrompt,
  buildCellsDeltaSchema,
  buildCellsPrompt,
  buildTextRangePrompt,
  buildReplaceRowDeltaSchema,
  buildReplaceRowPrompt,
  buildRowsDeltaSchema,
  buildSectionRewritePrompt,
  buildTextDeltaSchema,
  buildRubricCriterionDeltaSchema,
  buildRubricCriterionPrompt,
  buildRubricLevelDeltaSchema,
  buildRubricLevelPrompt,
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
  const isArrayTarget = Array.isArray(baseValue);

  switch (authorization.mode) {
    case "html_text_ranges":
      return buildRichtextDeltaTask({ authorization, instruction, baseValue, course });
    case "html_append_criteria":
      return {
        operation: "APPEND", unit: "criterion",
        zodSchema: buildRubricCriterionDeltaSchema(authorization.levelNames, { minimumAdditions: authorization.minimumAdditions }),
        prompt: buildRubricCriterionPrompt({ targetSection: key, levelNames: authorization.levelNames, minimumAdditions: authorization.minimumAdditions, instruction, existingText: baseValue, course, constraints, authorizationSummary }),
        changes: output => ({ criteria: output.criteria }),
      };
    case "html_append_levels":
      return {
        operation: "APPEND", unit: "level",
        zodSchema: buildRubricLevelDeltaSchema(authorization.criterionNames, { minimumAdditions: authorization.minimumAdditions }),
        prompt: buildRubricLevelPrompt({ targetSection: key, criterionNames: authorization.criterionNames, minimumAdditions: authorization.minimumAdditions, instruction, existingText: baseValue, course, constraints, authorizationSummary }),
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
      };
    }
    case "append_text": {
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
    case "append_rubric_criterion": {
      return {
        unit: "criterion",
        zodSchema: buildRubricCriterionDeltaSchema(authorization.levelNames, {
          minimumAdditions: authorization.minimumAdditions,
        }),
        prompt: buildRubricCriterionPrompt({
          targetSection: key,
          levelNames: authorization.levelNames,
          criteriaHeader: authorization.criteriaHeader,
          minimumAdditions: authorization.minimumAdditions,
          instruction,
          existingText: baseValue,
          course,
          constraints,
          authorizationSummary,
        }),
        changes: (output) => ({ criteria: output.criteria }),
      };
    }
    case "append_rubric_level": {
      return {
        unit: "level",
        zodSchema: buildRubricLevelDeltaSchema(authorization.criterionNames, {
          minimumAdditions: authorization.minimumAdditions,
        }),
        prompt: buildRubricLevelPrompt({
          targetSection: key,
          criterionNames: authorization.criterionNames,
          minimumAdditions: authorization.minimumAdditions,
          instruction,
          existingText: baseValue,
          course,
          constraints,
          authorizationSummary,
        }),
        changes: (output) => ({ levels: output.levels }),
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
    case "cells": {
      return {
        targetRowIndex: authorization.rowIndex,
        zodSchema: buildCellsDeltaSchema(authorization.fields),
        prompt: buildCellsPrompt({
          targetSection: key,
          rowIndex: authorization.rowIndex,
          fields: authorization.fields,
          instruction,
          existingRow: baseValue?.[authorization.rowIndex] ?? null,
          course,
          constraints,
          authorizationSummary,
        }),
        changes: (output) => ({ patch: output.patch }),
      };
    }
    case "text_range": {
      if (typeof authorization.replaceText === "string") {
        return { deterministic: true, changes: { findText: authorization.findText, replaceText: authorization.replaceText } };
      }
      return {
        zodSchema: buildTextDeltaSchema("newText"),
        prompt: buildTextRangePrompt({
          targetSection: key,
          findText: authorization.findText,
          instruction,
          existingText: baseValue,
          course,
          constraints,
          authorizationSummary,
        }),
        // The authorized range is server-owned; only the replacement wording is
        // the model's. A claimed range of its own never reaches validation.
        changes: (output) => ({
          findText: authorization.findText,
          replaceText: authorization.replaceText ?? output.newText,
        }),
      };
    }
    case "replace_row": {
      if (!loop) return { error: `Section "${key}" has no AI-editable template fields.` };
      return {
        targetRowIndex: authorization.rowIndex,
        zodSchema: buildReplaceRowDeltaSchema(loop),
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
    case "section_text": {
      return {
        zodSchema: buildTextDeltaSchema("text"),
        prompt: buildSectionRewritePrompt({
          targetSection: key,
          isText: !isArrayTarget,
          instruction,
          existingValue: baseValue,
          course,
          constraints,
          authorizationSummary,
        }),
        changes: (output) => output.text,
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
  operation,
  targetSection,
  includeKeys,
  currentContents = {},
  structure,
  course = {},
  curriculumContext = {},
  lockedFields = {},
  llmModel = null,
  minimumAdditions = 1,
  onEvent = null,
  deps = null,
}) {
  const callModel = deps?.callModel ?? defaultCallModel;
  const locked = lockedFieldNames({ lockedFields });
  const keys = (Array.isArray(includeKeys) && includeKeys.length > 0 ? includeKeys : [targetSection])
    .filter(Boolean);

  // 1. Resolve and freeze each target before generating replacement wording.
  const tasks = [];
  for (const key of keys) {
    const baseValue = currentContents?.[key];
    const derived = deriveAuthorization({
      instruction,
      operation,
      targetSection: key,
      currentContents,
      structure,
      minimumAdditions,
    });
    if (derived.clarification) {
      const err = new AppError(derived.clarification, 422);
      err.requiresClarification = true;
      throw err;
    }
    // A blank or structurally-typed sibling key (only reachable when the run
    // carries several selected sections) holds no content to protect: the scope
    // stays that one section, filled from scratch. Anything the instruction did
    // resolve is already pinned by `derived.authorization`.
    let authorization =
      derived.authorization ??
      (typeof baseValue === "string" || baseValue === undefined || baseValue === null
        ? { mode: "section_text", targetSection: key }
        : { mode: "section_rows", targetSection: key });
    if (authorization.mode === "semantic_richtext") {
      onEvent?.("resolving", `Locating the requested edit within ${key}, preserving the saved document structure.`);
      authorization = await resolveRichtextAuthorization({
        html: baseValue, instruction, targetSection: key, course, callModel, llmModel, structure,
      });
    }
    const authorizationSummary = describeAuthorization(authorization);
    const loop = loopForSection(structure, locked, key);
    if (sectionRoleOf(key, structure) === "learning_plan" && !learningPlanColumnRoles(loop).weekField) {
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
    if (operation === "APPEND" && sectionRoleOf(key, structure) === "learning_plan" && Number.isInteger(constraints.termWeeks)) {
      const requestedText = instruction.split(/\b(?:preserve|do not change|do not modify)\b/i)[0];
      const requestedWeeks = [...requestedText.matchAll(/\bweeks?\s*(\d+)(?:\s*[-–]\s*(\d+))?/gi)];
      const outsideTerm = requestedWeeks.find((match) => Number(match[2] ?? match[1]) > constraints.termWeeks);
      if (outsideTerm) throw new AppError(`Week ${outsideTerm[2] ?? outsideTerm[1]} exceeds the configured term length of ${constraints.termWeeks} weeks. No rows were added.`, 422);
    }
    const task = buildDeltaTask({
      authorization,
      operation,
      key,
      loop,
      baseValue,
      instruction,
      course,
      constraints,
      minimumAdditions,
      authorizationSummary,
    });
    if (task.error) throw new AppError(task.error, 400);
    if (task.prompt) {
      const dependencies = Object.fromEntries(proposalService.dependencySectionsFor(key, structure)
        .map((section) => [section, currentContents[section]])
        .filter(([, value]) => value !== undefined));
      task.prompt += `\n\nEXISTING SYLLABUS DEPENDENCIES — read-only facts; align the new content with these sections, never modify them:\n${JSON.stringify(dependencies)}`;
    }
    tasks.push({ key, baseValue, authorization, authorizationSummary, constraints, task });
  }

  // 2. Fill each authorized target, bounded: initial attempt + MAX_REPAIR_ATTEMPTS.
  const groups = [];
  for (let index = 0; index < tasks.length; index += 1) {
    const { key, authorization, authorizationSummary, constraints, task } = tasks[index];
    const id = `group_${index + 1}`;
    if (authorization.mode === "append_references") {
      const subject = {
        title: course.title ?? null,
        code: course.courseCode ?? null,
        description: course.description ?? null,
      };
      const lookup = deps?.lookupBook ?? createLookupBookTool({ count: 0 }, subject).execute;
      const topics = proposalService.dependencySectionsFor(key, structure)
        .filter((section) => sectionRoleOf(section, structure) === "learning_plan")
        .flatMap((section) => {
          const topicField = learningPlanColumnRoles(loopForSection(structure, locked, section)).topicField;
          return topicField && Array.isArray(currentContents[section])
            ? currentContents[section].map((row) => row[topicField]) : [];
        });
      const queries = await anchoredTopicTexts(topics, subject);
      if (!queries.length && subject.title) queries.push(subject.title);
      const catalog = new Map();
      const floor = authorization.minimumAdditions ?? 1;
      for (const query of [...new Set(queries)].slice(0, MAX_BOOK_SEARCHES)) {
        const result = await lookup({ query: query.slice(0, 200) });
        for (const entry of parseCatalogEntries([result])) {
          if (entry.refId && entry.citation && !String(currentContents[key]).includes(entry.citation)) {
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
        return { changes: { citations }, error: citations.length < floor ? [`Select at least ${floor} unique server-verified RefIds.`] : null };
      };
    }

    if (task.deterministic) {
      groups.push({
        id,
        operation,
        targetSection: key,
        targetRowIndex: task.targetRowIndex,
        authorization,
        authorizationSummary,
        constraints,
        changes: task.changes,
      });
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

    for (let attempt = 0; attempt <= MAX_REPAIR_ATTEMPTS; attempt += 1) {
      let output;
      const toolTexts = [];
      try {
        output = await callModel({
          llmModel,
          systemPrompt: DELTA_SYSTEM_PROMPT,
          syllabusPrompt: task.prompt + feedback,
          zodSchema: task.zodSchema,
          structure,
          schemaOptions,
          tools: task.requiresTools ? {
            lookupBook: createLookupBookTool({ count: 0 }, {
              title: course?.title ?? null,
              code: course?.courseCode ?? null,
              description: course?.description ?? null,
            }),
          } : {},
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
        operation: task.operation ?? operation,
        targetSection: key,
        targetRowIndex: task.targetRowIndex ?? authorization.rowIndex,
        minimumAdditions: task.unit ? authorization.minimumAdditions : authorization.mode === "append_rows" ? minimumAdditions : undefined,
        authorization,
        authorizationSummary,
        constraints,
        changes: grounded?.changes ?? task.changes(output),
      };

      const check = proposalService.validateProposal(
        { requiresClarification: false, groups: [group] },
        currentContents,
        { structure },
      );
      if (check.valid && operation === "REGENERATE" && deepEquals(check.candidateContents[key], currentContents[key])) {
        check.valid = false;
        check.errors.push("The generated section is unchanged. No new version was created.");
      }
      if (check.valid && !grounded?.error) {
        groups.push(group);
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
