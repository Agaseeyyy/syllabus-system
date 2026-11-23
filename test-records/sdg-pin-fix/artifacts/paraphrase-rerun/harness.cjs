"use strict";
/**
 * READ-ONLY SDG paraphrase probe.
 * Invokes the REAL backend operation planner / value modules with the real
 * clone structure + shared context, real model/transport (env loaded from the
 * same ai_config DB row the backend uses), temperature 0. No applies, no
 * writes to any draft. Only local artifact files are written.
 *
 * Usage:
 *   node harness.cjs plan   [caseIndex|all] [reps]
 *   node harness.cjs full   [caseIndex|all] [reps]
 */
const fs = require("node:fs");
const path = require("node:path");

const BACKEND = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const OUT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/test-records/sdg-pin-fix/artifacts/paraphrase-rerun";
const ART = path.join(OUT, "artifacts");
fs.mkdirSync(ART, { recursive: true });
// dotenv/config (loaded by db/index.js) resolves .env from cwd; use the backend's.
process.env.DOTENV_CONFIG_PATH = path.join(BACKEND, ".env");

const PARAPHRASES = [
  { id: 1,  text: "add topic sdgs for the content area, do not change already existing topics there", kind: "control" },
  { id: 2,  text: "add SDG tags to the content area only, keep the topics unchanged", kind: "paraphrase" },
  { id: 3,  text: "map the content area topics to the relevant SDGs, don't rewrite the topics", kind: "paraphrase" },
  { id: 4,  text: "assign sustainability goals to the content area, preserve all existing text", kind: "paraphrase" },
  { id: 5,  text: "tag each content area topic with the applicable SDGs; do not alter the topics", kind: "paraphrase" },
  { id: 6,  text: "add the sustainable development goals to the content area, no topic changes", kind: "paraphrase" },
  { id: 7,  text: "update the topic SDGs in the content area without changing the topics", kind: "paraphrase" },
  { id: 8,  text: "put SDG labels on the content area topics, leave the text as is", kind: "paraphrase" },
  { id: 9,  text: "add SDG4, SDG9, SDG11 to the content area topics", kind: "explicit-ids" },
  { id: 10, text: "clear the topic SDGs in the content area", kind: "clear" },
  { id: 11, text: "add SDGs to the learning plan", kind: "section-named" },
  { id: 12, text: "add SDGs to the course outline", kind: "wrong-section" },
  { id: 13, text: "reword the Week 3 topic to Digital Logic", kind: "non-sdg-control" },
];

function pickCases(arg) {
  if (!arg || arg === "all") return PARAPHRASES;
  const ids = arg.split(",").map(Number);
  return PARAPHRASES.filter(p => ids.includes(p.id));
}

(async () => {
  const mode = process.argv[2] || "plan";
  const cases = pickCases(process.argv[3]);
  const reps = Number(process.argv[4] || 2);

  // 1. Load model config from the SAME ai_config row the backend loaded at boot.
  const { prisma } = require(path.join(BACKEND, "src/shared/lib/db"));
  const cfg = await prisma.aiConfig.findFirst();
  if (!cfg?.model || !cfg?.apiKey) throw new Error("no ai_config model/key");
  process.env.LLM_MODEL = cfg.model;
  process.env.CUSTOM_BASE_URL = cfg.baseUrl || "";
  process.env.LLM_API_KEY = cfg.apiKey || "";
  await prisma.$disconnect();

  // 2. Load real backend modules AFTER env is set.
  const { generateOnce } = require(path.join(BACKEND, "src/modules/ai/llm/llm-call"));
  const { getVercelModel, describeModel } = require(path.join(BACKEND, "src/shared/lib/llm-client"));
  const { resolveOperationScopes } = require(path.join(BACKEND, "src/modules/ai/generation/operation-planner"));
  const { createDocumentContext } = require(path.join(BACKEND, "src/modules/ai/generation/document-context"));
  const { buildOperationDocument } = require(path.join(BACKEND, "src/modules/ai/generation/operation-document"));
  const { runOperationUpdate } = require(path.join(BACKEND, "src/modules/ai/generation/operation-run"));
  const { applyOperationGroup } = require(path.join(BACKEND, "src/modules/ai/generation/operation-executor"));

  const llmModel = getVercelModel();
  const modelInfo = describeModel(llmModel);

  // 3. Real clone payload + structure (read-only snapshot).
  const draft = JSON.parse(fs.readFileSync(path.join(OUT, "clone-draft.snapshot.json"), "utf8"));
  const s = draft.syllabus ?? draft;
  const structure = s.template.structure;
  const contentsBase = s.contents;
  const strip = html => String(html ?? "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  const course = {
    courseCode: s.courses?.courseCode ?? strip(contentsBase.course_code),
    title: s.courses?.title ?? strip(contentsBase.course_title),
    description: strip(s.standardsContext?.courseDescription ?? contentsBase.course_description ?? ""),
  };
  const curriculumContext = {
    courseSdgIds: s.choiceSelections?._courseSdgs ?? contentsBase._courseSdgIds,
    programId: s.standardsContext?.programId,
    templateId: s.template?.id,
    academicYear: s.academicYear,
    semester: s.semester,
  };
  const locked = new Set();
  const keys = []; // all sections, mirrors full/auto with no includeKeys

  const results = [];
  for (const p of cases) {
    for (let rep = 1; rep <= reps; rep++) {
      const callLog = [];
      const loggedCall = async args => {
        const label = /Resolve an instructor's requested edits/i.test(args.systemPrompt || "") ? "planner"
          : /Independently verify/i.test(args.systemPrompt || "") ? "reviewer"
          : /Supply values for server-authorized/i.test(args.systemPrompt || "") ? "value" : "other";
        const out = await generateOnce({ ...args, temperature: 0 });
        callLog.push({ label, systemPrompt: args.systemPrompt, syllabusPrompt: args.syllabusPrompt,
          maxTokens: args.maxTokens, temperature: 0, result: out });
        return out;
      };

      const rec = { id: p.id, kind: p.kind, instruction: p.text, rep, mode, model: modelInfo,
        startedAt: new Date().toISOString(), error: null };
      const t0 = Date.now();
      try {
        const contents = structuredClone(contentsBase);
        const document = buildOperationDocument({ contents, structure, keys, locked });
        const docCtx = createDocumentContext({ contents, structure, course, curriculumContext,
          callModel: generateOnce, llmModel, signal: undefined });

        if (mode === "plan") {
          const res = await resolveOperationScopes({ instruction: p.text, keys, currentContents: contents,
            structure, locked, course, callModel: loggedCall, llmModel, signal: undefined,
            documentContext: docCtx, webReferencesAvailable: false });
          rec.scopes = res.scopes.map(scope => ({
            targetSection: scope.key,
            operations: scope.operations.map(op => {
              const t = document.targets.get(op.targetId);
              const owner = t?.owner ?? t;
              return { kind: op.kind, targetId: op.targetId, field: owner?.field ?? null,
                targetKind: t?.kind ?? null, targetLabel: t?.public?.label ?? null,
                rowIndex: owner?.rowIndex ?? null, findText: op.findText ?? null,
                position: op.position ?? null, count: op.count ?? null, instruction: op.instruction };
            }),
          }));
          rec.citationRequest = res.citationRequest;
          rec.webReferencesRequested = res.webReferencesRequested;
        } else {
          const res = await runOperationUpdate({ instruction: p.text, keys, currentContents: contents,
            structure, locked, course, curriculumContext, callModel: loggedCall,
            contextCallModel: generateOnce, llmModel, onEvent: (type, msg) => {
              rec.events ??= []; rec.events.push({ type, msg: String(msg).slice(0, 300) });
            }, signal: undefined, catalogEvidence: {}, priorityBooks: [], exclusiveBooks: false });
          rec.authorizationSummaries = res.authorizationSummaries;
          rec.groups = res.groups.map(g => {
            const out = { targetSection: g.targetSection, operation: g.operation,
              operations: (g.metadata?.operations ?? []).map(op => ({ kind: op.kind, targetId: op.targetId,
                instruction: op.instruction, location: op.location })),
              valuePayloads: (g.changes?.values ?? []).map(v => v.value),
              sdgMappings: g.metadata?.sdgMappings ?? [],
              citationRequest: g.metadata?.citationRequest ?? null };
            // Apply locally (no persistence) to observe resulting _sdgIds / text.
            try {
              const candidate = applyOperationGroup(contents[g.targetSection], g.authorization, g.changes, structure, []);
              out.resultRows = (Array.isArray(candidate) ? candidate : []).map((row, i) => ({
                rowIndex: i, time_frame: row.time_frame, sdgIds: row._sdgIds,
                content_area: row.content_area,
              }));
            } catch (e) { out.applyError = String(e.message).slice(0, 300); }
            return out;
          });
        }
      } catch (error) {
        rec.error = { name: error.name, message: String(error.message).slice(0, 600),
          reasonCode: error.reasonCode ?? null, requiresClarification: !!error.requiresClarification };
      }
      rec.durationMs = Date.now() - t0;
      rec.callSummary = callLog.map(c => ({ label: c.label, maxTokens: c.maxTokens }));
      rec.rawCalls = callLog;
      const file = path.join(ART, `p${String(p.id).padStart(2,"0")}_r${rep}_${mode}.json`);
      fs.writeFileSync(file, JSON.stringify(rec, null, 2));
      results.push({ id: p.id, rep, file, error: rec.error, scopes: rec.scopes, groups: rec.groups,
        groupCount: rec.groups?.length ?? 0, durationMs: rec.durationMs });
      console.log(`[${mode}] p${p.id} r${rep} ${rec.error ? "ERR:" + (rec.error.reasonCode || rec.error.message.slice(0,60)) : "ok"} ` +
        (rec.scopes ? rec.scopes.map(sc => `${sc.operations.map(o=>o.kind+"@"+(o.field||"?")).join("+")}`).join(" | ")
                    : (rec.groups||[]).map(g=>`${g.targetSection}:${g.operations.map(o=>o.kind).join("+")}`).join(" | ")) +
        ` ${rec.durationMs}ms`);
    }
  }
  fs.writeFileSync(path.join(OUT, `results-${mode}.json`), JSON.stringify(results, null, 2));
  console.log("DONE", mode, results.length, "reps");
})().catch(e => { console.error("FATAL", e); process.exit(1); });
