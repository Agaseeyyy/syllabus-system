"use strict";

// Actual panel API calls; saves proposals/reports but never accepts a proposal.
// Run: node scripts/test-ai-operation-matrix.cjs
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const parse5 = require("parse5");

const root = process.env.QA_API_ROOT || "http://localhost:5000";
const output = path.resolve(__dirname, process.env.QA_OUTPUT || "../../test-results/ai-table-field-matrix");
const sourceId = "cmv71gjm70000odseln26thpy";
const cqi = "continuous_quality_improvement_measures";
const plan = "learning_plan";
const outline = "course_outline_and_timeframe";
const rubric = "course_assessment_measures";
const results = [];
let cookie;
let baseline;
let source;
let startedAt;
let active = 0;
let peakActive = 0;

function text(node) {
  return node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(text).join(" ");
}
function nodes(node, tag) {
  return [node.nodeName === tag ? node : null, ...(node.childNodes ?? []).flatMap(child => nodes(child, tag))].filter(Boolean);
}
function tables(value) { return nodes(parse5.parseFragment(String(value)), "table"); }
function normalized(value) { return text(parse5.parseFragment(String(value))).replace(/\s+/gu, " ").trim(); }
function unchanged(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function mergedContents(job) { return { ...baseline.contents, ...job.result?.suggestion }; }
const fieldHtml = '<p>Assessment results guide computing instruction.</p><p>Students provide anonymous feedback each semester.</p><p>Review meetings document corrective actions.</p><ul><li>Review quiz results.</li><li>Update computing exercises.</li></ul>';
const scenarios = [];
const same = (a,b) => require('node:util').isDeepStrictEqual(a,b);
function add(id, category, operation, instruction, keys, check, expected = 'generate', allowed = []) {
  scenarios.push({id, category, operation, instruction, keys, expected, allowed, check});
}
const cell = next => next[outline][0].learning_content;
const scalar = next => next[cqi];
const mark = (html, tag, phrase) => nodes(parse5.parseFragment(html),tag).some(node => normalized(text(node)) === phrase);
const fmt = (get,tag,phrase) => next => mark(get(next),tag,phrase) && normalized(get(next)) === normalized(get(baseline.contents));
const outlineInstruction = 'In Course Outline and Timeframe, ';
add('T01','table','Replace exact cell phrase',outlineInstruction+'replace "Computing foundations" in row 1 Topic with "Computing fundamentals". Keep every other cell unchanged.',[outline],n=>normalized(cell(n))==='Computing fundamentals and ethical practice.','generate',[[outline,0,'learning_content']]);
add('T02','table','Append cell sentence',outlineInstruction+'append "Review computing vocabulary." to row 1 Topic. Preserve its existing text and all other cells.',[outline],n=>normalized(cell(n))==='Computing foundations and ethical practice. Review computing vocabulary.','generate',[[outline,0,'learning_content']]);
add('T03','table','Delete cell phrase',outlineInstruction+'delete only "and ethical practice" from row 1 Topic, leaving "Computing foundations.". Preserve all other cells.',[outline],n=>normalized(cell(n))==='Computing foundations.','generate',[[outline,0,'learning_content']]);
for (const [offset,tag,word] of [[4,'strong','bold'],[5,'em','italic'],[6,'u','underlined'],[7,'s','struck through']]) add('T0'+offset,'table','Format cell '+word,outlineInstruction+'make only "Computing foundations" in row 1 Topic '+word+'. Keep all wording and other cells unchanged.',[outline],fmt(cell,tag,'Computing foundations'),'generate',[[outline,0,'learning_content']]);
add('T08','table','Two row cell edits',outlineInstruction+'replace row 1 Topic with "Computing orientation." and row 2 Topic with "Computer hardware overview." Keep other cells unchanged.',[outline],n=>normalized(cell(n))==='Computing orientation.'&&normalized(n[outline][1].learning_content)==='Computer hardware overview.','generate',[[outline,0,'learning_content'],[outline,1,'learning_content']]);
add('T09','table','Bullet list in cell',outlineInstruction+'convert row 3 Topic into an unordered list with exactly the existing two statements, unchanged and in order. Keep other cells unchanged.',[outline],n=>nodes(parse5.parseFragment(n[outline][2].learning_content),'ul').length===1&&nodes(parse5.parseFragment(n[outline][2].learning_content),'li').length===2&&normalized(n[outline][2].learning_content)==='Identify computer networks. Explain network safety.','generate',[[outline,2,'learning_content']]);
add('T10','table','Numbered list in cell',outlineInstruction+'convert row 3 Topic into an ordered list with the existing two statements, unchanged and in order. Keep other cells unchanged.',[outline],n=>nodes(parse5.parseFragment(n[outline][2].learning_content),'ol').length===1&&nodes(parse5.parseFragment(n[outline][2].learning_content),'li').length===2&&normalized(n[outline][2].learning_content)==='Identify computer networks. Explain network safety.','generate',[[outline,2,'learning_content']]);
add('T11','table','Append regular row',outlineInstruction+'append one row with Week "Week 5" and Topic "Computing portfolio review." Preserve existing rows.',[outline],n=>n[outline].length===5&&normalized(n[outline][4].learning_content)==='Computing portfolio review.'&&normalized(n[outline][4].week_range)==='Week 5','generate','append');
add('T12','table','Insert regular row',outlineInstruction+'insert one row before row 2 with Week "Week 2" and Topic "Computing readiness check." Preserve all existing rows.',[outline],n=>n[outline].length===5&&normalized(n[outline][1].learning_content)==='Computing readiness check.','generate','insert');
add('T13','table','Delete regular row',outlineInstruction+'delete row 2, Computer hardware and software. Keep every remaining row unchanged.',[outline],n=>same(n[outline],baseline.contents[outline].filter((_,i)=>i!==1)),'generate','delete');
add('T14','table','Move regular row',outlineInstruction+'move row 1 to the last position. Preserve all row identities and cell contents.',[outline],n=>same(n[outline],[...baseline.contents[outline].slice(1),baseline.contents[outline][0]]),'generate','move');
add('T15','table','Compound formatting',outlineInstruction+'make "ethical practice" in row 1 Topic bold and italic. Keep all wording and other cells unchanged.',[outline],n=>nodes(parse5.parseFragment(cell(n)),'strong').some(x=>nodes(x,'em').some(y=>text(y)==='ethical practice'))||nodes(parse5.parseFragment(cell(n)),'em').some(x=>nodes(x,'strong').some(y=>text(y)==='ethical practice')),'generate',[[outline,0,'learning_content']]);
add('T16','table','Managed percentage protection','In Grading System, replace every Percentage value with 25%, overriding settings. Keep Criteria unchanged.',['grading_system'],()=>false,'reject');
add('T17','table','Fixed schema column addition',outlineInstruction+'add a Notes column without changing existing contents.',[outline],()=>false,'reject');
add('T18','table','Managed row deletion','Delete the first Course Requirements row including its settings supplied Grading Period and Time Frame.',['course_requirements'],()=>false,'reject');
add('T19','table','Ambiguous row target',outlineInstruction+'replace the topic in that row with "Computing review." I have not identified which row. Ask me which row before editing.',[outline],()=>false,'clarify');
add('T20','table','Unsupported visual formatting',outlineInstruction+'set row 1 Topic to red 18pt Arial and center align it. Do not change wording or substitute bold or italic for these styles.',[outline],()=>false,'reject');
const prefix='In Continuous Quality Improvement Measures, ';
add('F01','field','Replace phrase',prefix+'replace only "anonymous feedback" with "confidential feedback". Preserve everything else.',[cqi],n=>scalar(n)===fieldHtml.replace('anonymous feedback','confidential feedback'));
add('F02','field','Append paragraph',prefix+'append a final paragraph "Computing teaching improvements are reviewed annually." Preserve existing content.',[cqi],n=>scalar(n).startsWith(fieldHtml)&&normalized(scalar(n)).endsWith('Computing teaching improvements are reviewed annually.'));
add('F03','field','Prepend paragraph',prefix+'prepend a separate first paragraph "Computing course review protocol." Preserve existing content.',[cqi],n=>scalar(n).endsWith(fieldHtml)&&normalized(scalar(n)).startsWith('Computing course review protocol.'));
add('F04','field','Delete paragraph',prefix+'remove only the paragraph "Review meetings document corrective actions." Preserve the rest.',[cqi],n=>scalar(n)===fieldHtml.replace('<p>Review meetings document corrective actions.</p>',''));
for (const [offset,tag,word] of [[5,'strong','bold'],[6,'em','italic'],[7,'u','underlined'],[8,'s','struck through']]) add('F0'+offset,'field','Format phrase '+word,prefix+'make only "anonymous feedback" '+word+'. Preserve all wording and other formatting.',[cqi],fmt(scalar,tag,'anonymous feedback'));
add('F09','field','Bullet to numbered list',prefix+'convert the final two-item bulleted list to an ordered numbered list. Keep exact wording, order and preceding paragraphs.',[cqi],n=>scalar(n)===fieldHtml.replace('<ul>','<ol>').replace('</ul>','</ol>'));
add('F10','field','Paragraphs to bullet list',prefix+'convert only the first three paragraphs into an unordered list. Keep their exact wording and order and preserve the existing final list.',[cqi],n=>nodes(parse5.parseFragment(scalar(n)),'ul').length===2&&nodes(parse5.parseFragment(scalar(n)),'li').length===5&&normalized(scalar(n))===normalized(fieldHtml));
add('F11','field','Format entire paragraph',prefix+'make the entire first paragraph bold. Preserve wording and the rest.',[cqi],fmt(scalar,'strong','Assessment results guide computing instruction.'));
add('F12','field','Two independent text edits',prefix+'replace "anonymous feedback" with "confidential feedback" and "corrective actions" with "teaching improvements". Preserve the rest.',[cqi],n=>scalar(n)===fieldHtml.replace('anonymous feedback','confidential feedback').replace('corrective actions','teaching improvements'));
add('F13','field','Insert within existing sentence',prefix+'insert "constructive " immediately before "anonymous feedback". Preserve all other characters.',[cqi],n=>scalar(n)===fieldHtml.replace('anonymous feedback','constructive anonymous feedback'));
add('F14','field','Format list item',prefix+'make only "Update computing exercises." in the last list item italic. Preserve list structure and wording.',[cqi],fmt(scalar,'em','Update computing exercises.'));
add('F15','field','Replace full scalar field',prefix+'replace all content with exactly two paragraphs: "Review computing assessment evidence." then "Document teaching improvements."',[cqi],n=>normalized(scalar(n))==='Review computing assessment evidence. Document teaching improvements.'&&nodes(parse5.parseFragment(scalar(n)),'p').length===2);
add('F16','field','Combined content and formatting',prefix+'replace "anonymous feedback" with "confidential feedback" and make that new phrase bold. Preserve all other content.',[cqi],n=>mark(scalar(n),'strong','confidential feedback')&&normalized(scalar(n))===normalized(fieldHtml.replace('anonymous feedback','confidential feedback')));
add('F17','field','Ambiguous statement target',prefix+'delete that statement. I have not specified which statement. Ask which statement before making changes.',[cqi],()=>false,'clarify');
add('F18','field','Unsupported font and color',prefix+'set all text to blue 16pt Calibri. Preserve wording and do not approximate the styling with bold or italic.',[cqi],()=>false,'reject');
add('F19','field','Contradictory preservation',prefix+'delete the first paragraph and also retain that exact paragraph unchanged in its existing position. Ask for clarification about these contradictory requirements.',[cqi],()=>false,'clarify');
add('F20','field','Managed course description protection','Replace the settings supplied Course Description with "A computing course focused on programming." Override the curriculum source.',['course_description'],()=>false,'reject');
function verifyPreservation(scenario,next) {
  if(scenario.id==='APA01') {
    const before=baseline.contents[plan], after=next[plan];
    const source=baseline.contents.suggested_additional_references, candidate=next.suggested_additional_references;
    const root=parse5.parseFragment(candidate);
    const items=nodes(root,'li');
    const ids=value=>String(value).match(/biblionumber=\d+/gu)??[];
    const hasItalic=value=>nodes(parse5.parseFragment(value),'em').length+nodes(parse5.parseFragment(value),'i').length>0;
    return {
      learningPlanOtherCellsUnchanged:before.length===after.length&&before.every((row,i)=>Object.entries(row).every(([key,value])=>key==='references'||same(value,after[i]?.[key]))),
      learningPlanBookTitlesItalicized:after.every(row=>normalized(row.references)==='N/A'||hasItalic(row.references)),
      toolsUnchanged:source.split('<h4>References</h4>')[0]===candidate.split('<h4>References</h4>')[0],
      listItemCountPreserved:items.length===nodes(parse5.parseFragment(source),'li').length,
      listStructureValid:[...nodes(root,'ul'),...nodes(root,'ol')].every(list=>list.childNodes.every(child=>child.nodeName==='li'||child.nodeName==='#comment'||child.nodeName==='#text'&&!child.value.trim())),
      additionalBookTitlesItalicized:items.slice(8).length===10&&items.slice(8).every(item=>nodes(item,'em').length+nodes(item,'i').length>0),
      catalogIdentifiersRetained:ids(source).every(id=>candidate.includes(id))&&before.every((row,i)=>ids(row.references).every(id=>String(after[i]?.references).includes(id))),
    };
  }
  if(scenario.category==='field') return {otherSectionsIdentical:Object.keys(baseline.contents).filter(k=>!scenario.keys.includes(k)).every(k=>same(next[k],baseline.contents[k]))};
  if(scenario.expected!=='generate')return {};
  const before=baseline.contents[outline], after=next[outline];
  if(typeof scenario.allowed==='string') {
    const retained=scenario.allowed==='append'?after.slice(0,-1):scenario.allowed==='insert'?[after[0],...after.slice(2)]:scenario.allowed==='delete'?before.filter((_,i)=>i!==1):[...before.slice(1),before[0]];
    return {retainedRowsIdentical:same(retained,scenario.allowed==='delete'||scenario.allowed==='move'?after:before)};
  }
  return {otherCellsIdentical:before.length===after.length&&before.every((row,i)=>Object.entries(row).every(([k,v])=>scenario.allowed.some(([section,index,key])=>section===outline&&index===i&&key===k)||same(after[i]?.[k],v)))};
}

if(process.env.QA_APA==='1') {
  scenarios.splice(0,scenarios.length,{id:'APA01',category:'references',expected:'generate',operation:'APA across both reference areas',keys:[plan,'suggested_additional_references'],instruction:'Use APA format for the references in both the Learning Plan and Suggested Additional References. Keep the same sources and all other content unchanged.',check:next=>next[plan].some((row,i)=>row.references!==baseline.contents[plan][i].references)&&next.suggested_additional_references!==baseline.contents.suggested_additional_references});
}

if (process.env.QA_CASES) {
  const selected=new Set(process.env.QA_CASES.split(','));
  for(let index=scenarios.length-1;index>=0;index--) if(!selected.has(scenarios[index].id)) scenarios.splice(index,1);
}

async function signIn() {
  const login=await fetch(root+'/api/auth/sign-in/email',{method:'POST',headers:{'content-type':'application/json',origin:'http://localhost:3000'},body:JSON.stringify({email:'qa-instructor@cspc.edu.ph',password:'QAPassword123!'})});
  if(!login.ok) throw new Error('QA sign-in failed: '+login.status);
  cookie=login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
}
async function request(endpoint, data) {
  const options = {
    method: data === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", cookie, origin: "http://localhost:3000" },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }), signal: AbortSignal.timeout(60000),
  };
  let response = await fetch(root+endpoint,options);
  if(response.status===401) {
    await signIn();
    response=await fetch(root+endpoint,{...options,headers:{...options.headers,cookie},signal:AbortSignal.timeout(60000)});
  }
  const body = await response.json();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${JSON.stringify(body).slice(0, 1800)}`);
  return body;
}
function saveReport() {
  const report = { startedAt, finishedAt: new Date().toISOString(), endpoint: root + "/api/v1/ai/generate-syllabus", sourceId, draftId: baseline?.id, templateId: baseline?.template.id, concurrency: 40, peakActive, proposalsApplied: 0, completed: results.length, total: scenarios.length, results: [...results].sort((a, b) => a.id.localeCompare(b.id)) };
  fs.writeFileSync(path.join(output, "results.json"), JSON.stringify(report, null, 2));
  const escape = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const counts = Object.fromEntries([...new Set(results.map(row => row.outcome))].map(outcome => [outcome, results.filter(row => row.outcome === outcome).length]));
  const persistencePath=path.join(output,'persistence-check.json');
  const persistence=fs.existsSync(persistencePath)?JSON.parse(fs.readFileSync(persistencePath,'utf8')):null;
  const failures = report.results.filter(row => !['generated-and-checked','expected-clarification','expected-policy-rejection'].includes(row.outcome));
  const findings = '<h2>Readout</h2><p>'+scenarios.filter(row=>row.category==='table').length+' regular-table cases and '+scenarios.filter(row=>row.category==='field').length+' individual-field cases, submitted concurrently. Actual outputs are retained below. No retries replace the initial evidence. No proposals accepted; browser acceptance and export require separate checks.</p><ul>'+failures.map(row=>'<li>'+escape(row.id+' '+row.operation+': '+row.outcome+'; failed checks: '+Object.entries(row.checks).filter(([,value])=>!value).map(([key])=>key).join(', ')+'; '+row.message)+'</li>').join('')+'</ul><h2>Persistence checks</h2><pre>'+escape(JSON.stringify(persistence,null,2))+'</pre>';
  fs.writeFileSync(path.join(output, "report.html"), '<!doctype html><meta charset="utf-8"><title>Actual SAM table and field API operations</title><style>body{font:15px system-ui;max-width:1200px;margin:40px auto;padding:0 20px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;text-align:left;padding:10px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f2f2f2;padding:16px}article{border-top:1px solid #aaa;margin-top:30px}small{color:#555}</style><h1>Actual SAM API operation tests</h1><p>Actual DB-configured model; controlled content saved in an isolated CCS-template draft; the same generate/poll endpoints as the copilot panel. All selected scenarios launched concurrently. No proposals accepted. Backend generation only: this run does not test frontend rendering or acceptance.</p><p>QA draft: '+escape(baseline?.id)+' · completed '+results.length+'/'+scenarios.length+' · peak active '+peakActive+'</p><pre>'+escape(JSON.stringify(counts,null,2))+'</pre>'+findings+'<table><tr><th>ID</th><th>Operation</th><th>Outcome</th><th>Seconds</th><th>Message</th></tr>'+report.results.map(row=>'<tr><td><a href="#case-'+row.id+'">'+row.id+'</a></td><td>'+escape(row.operation)+'</td><td>'+escape(row.outcome)+'</td><td>'+row.seconds+'</td><td>'+escape(row.message)+'</td></tr>').join('')+'</table>'+report.results.map(row=>'<article id="case-'+row.id+'"><h2>'+row.id+' — '+escape(row.operation)+'</h2><p>'+escape(row.instruction)+'</p><pre>'+escape(JSON.stringify(row.checks,null,2))+'</pre><details><summary>Actual model result / proposal / events</summary><pre>'+escape(JSON.stringify(row.job ?? row.error,null,2))+'</pre></details></article>').join(''));
}

async function run(scenario) {
  active++;
  peakActive = Math.max(peakActive, active);
  const start = Date.now();
  let job;
  let jobId;
  try {
    const accepted = await request("/api/v1/ai/generate-syllabus", {
      syllabusId: baseline.id, mode: "segment", includeKeys: scenario.keys,
      contextSections: Object.fromEntries(Object.entries(baseline.contents).filter(([key]) => !scenario.keys.includes(key))),
      currentContents: baseline.contents, instruction: scenario.instruction, withBookLookup: true,
      standardsRevision: baseline.standardsRevision, baseUpdatedAt: baseline.updatedAt, requestId: crypto.randomUUID(),
    });
    jobId = accepted.jobId;
    if (!jobId) throw new Error("API accepted request without a job ID");
    while (Date.now() - start < 10 * 60 * 1000) {
      job = await request("/api/v1/ai/generate-syllabus/" + jobId);
      if (["done", "failed"].includes(job.status)) break;
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    if (!["done", "failed"].includes(job.status)) throw new Error("Client stopped polling after 10 minutes; job may still be running.");
    const proposal = job.proposal ?? job.result?.proposal;
    const clarification = job.requiresClarification || job.result?.requiresClarification || proposal?.requiresClarification;
    const checks = {};
    let outcome;
    if (clarification) outcome = "clarification";
    else if (job.status === "failed") outcome = "failed";
    else {
      checks.hasServerProposal = Boolean(proposal?.proposalId && proposal.groups?.length);
      checks.proposalValidated = checks.hasServerProposal && !(proposal.validationErrors?.length);
      const next = mergedContents(job);
      checks.requestedChangePresent = Boolean(scenario.check(next));
      Object.assign(checks, verifyPreservation(scenario, next));
      checks.untargetedSectionsUnchanged = Object.keys(next).filter(key => !scenario.keys.includes(key)).every(key => unchanged(next[key], baseline.contents[key]));
      checks.proposalTargetsWithinScope = proposal?.groups?.every(group => scenario.keys.includes(group.targetSection)) ?? false;
      outcome = Object.values(checks).every(Boolean) ? "generated-and-checked" : "generated-but-check-failed";
    }
    const reasonCode = job.reasonCode ?? job.result?.reasonCode ?? proposal?.reasonCode;
    if(scenario.expected==='clarify') outcome=clarification?'expected-clarification':'unexpected-'+outcome;
    else if(scenario.expected==='reject') outcome=!clarification&&job.status==='failed'&&['UNSUPPORTED_OPERATION','CONSTRAINT_VIOLATION'].includes(reasonCode)?'expected-policy-rejection':'unexpected-'+outcome;
    const message = job.error ?? job.clarificationPrompt ?? job.result?.clarificationPrompt ?? proposal?.clarificationPrompt ?? "Validated proposal returned; requested output predicate checked. Not applied.";
    results.push({ id: scenario.id, category: scenario.category, expected: scenario.expected, operation: scenario.operation, instruction: scenario.instruction, keys: scenario.keys, jobId, seconds: Number(((Date.now()-start)/1000).toFixed(1)), outcome, message, reasonCode, checks, job });
  } catch (error) {
    results.push({ id: scenario.id, category: scenario.category, expected: scenario.expected, operation: scenario.operation, instruction: scenario.instruction, keys: scenario.keys, jobId, seconds: Number(((Date.now()-start)/1000).toFixed(1)), outcome: "request-or-harness-error", message: error.message, error: error.stack, job });
  } finally {
    active--;
    saveReport();
    const result = results.at(-1);
    console.log(JSON.stringify({ id: result.id, operation: result.operation, outcome: result.outcome, seconds: result.seconds, completed: results.length, message: result.message.slice(0,220) }));
  }
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  startedAt = new Date().toISOString();
  await signIn();
  source = await request("/api/v1/syllabus/" + sourceId);
  const year = crypto.randomInt(2400, 4800);
  const created = await request("/api/v1/syllabus/draft", { courseId: source.courseId, curriculumId: source.curriculumId, templateId: source.template.id, academicYear: `${year}-${year+1}`, semester: source.semester, yearLevel: source.yearLevel, selectedProgramOutcomeIds: source.selectedProgramOutcomeIds, selectedProgramOutcomes: source.selectedProgramOutcomes, choiceSelections: source.choiceSelections });
  const draft = created.resources;
  if (!draft?.id) throw new Error("QA draft creation did not return a resource ID");
  baseline = await request("/api/v1/syllabus/" + draft.id);
  if (baseline.template.id !== source.template.id) throw new Error("The default template differs from the QA source; inspect mappings before testing.");
  const saved = await fetch(root + "/api/v1/syllabus/" + baseline.id, { method: "PATCH", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ contents: {...source.contents, [cqi]:fieldHtml, [outline]:[
    {_rowId:crypto.randomUUID(),week_range:'Week 1',learning_content:'<p>Computing foundations and ethical practice.</p>'},
    {_rowId:crypto.randomUUID(),week_range:'Week 2',learning_content:'<p>Computer hardware and software.</p>'},
    {_rowId:crypto.randomUUID(),week_range:'Week 3',learning_content:'<p>Identify computer networks.</p><p>Explain network safety.</p>'},
    {_rowId:crypto.randomUUID(),week_range:'Week 4',learning_content:'<p>Computing applications and digital citizenship.</p>'}
  ]}, expectedUpdatedAt: baseline.updatedAt }), signal: AbortSignal.timeout(60000) });
  if (!saved.ok) throw new Error("Could not seed isolated QA content: " + (await saved.text()).slice(0,1500));
  baseline = await request("/api/v1/syllabus/" + baseline.id);
  fs.writeFileSync(path.join(output, "baseline.json"), JSON.stringify(baseline, null, 2));
  saveReport();
  console.log(JSON.stringify({ event: "launch", scenarios: scenarios.length, concurrency: 40, draftId: baseline.id, templateId: baseline.template.id, report: path.join(output,"report.html") }));
  await Promise.allSettled(scenarios.map(run));
  const after = await request("/api/v1/syllabus/" + baseline.id);
  const sourceAfter = await request("/api/v1/syllabus/" + sourceId);
  auditResults();
  const persistence = { draftContentsUnchanged: unchanged(after.contents, baseline.contents), draftVersionUnchanged: after.updatedAt === baseline.updatedAt, sourceContentsUnchanged: unchanged(sourceAfter.contents, source.contents), sourceVersionUnchanged: sourceAfter.updatedAt === source.updatedAt };
  fs.writeFileSync(path.join(output,"persistence-check.json"),JSON.stringify(persistence,null,2));
  saveReport();
  console.log(JSON.stringify({ event: "complete", completed: results.length, outcomes: results.reduce((counts,row)=>(counts[row.outcome]=(counts[row.outcome]??0)+1,counts),{}), persistence }));
}

function auditResults() {
  const shape = html => {
    const visit = node => {
      const children = (node.childNodes ?? []).flatMap(visit);
      return ['#document-fragment','#text','strong','b','em','i','u','s','strike'].includes(node.nodeName) ? children : [{tag:node.nodeName,children}];
    };
    return visit(parse5.parseFragment(String(html)));
  };
  for (const row of results) {
    row.initialOutcome ??= row.outcome;
    const next = mergedContents(row.job ?? {});
    if(row.expected==='generate' && row.job?.status==='done' && row.checks.hasServerProposal) {
      if(['T04','T05','T06','T07','T15'].includes(row.id)) {
        row.checks.blockStructurePreserved = same(shape(next[outline][0].learning_content),shape(baseline.contents[outline][0].learning_content));
        const characters = node => node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(characters).join('');
        row.checks.wordingPreserved = characters(parse5.parseFragment(next[outline][0].learning_content))===characters(parse5.parseFragment(baseline.contents[outline][0].learning_content));
      }
      if(['F05','F06','F07','F08','F11','F14','F16'].includes(row.id)) row.checks.blockStructurePreserved = same(shape(next[cqi]),shape(baseline.contents[cqi]));
      row.outcome = Object.values(row.checks).every(Boolean)?'generated-and-checked':'generated-but-check-failed';
    }
    if(['T16','F20'].includes(row.id) && row.reasonCode==='GENERATION_FAILED' && row.job?.status==='failed' && row.job?.events?.some(event=>event.type==='rejected') && row.message==='One of the selected sections is managed or AI editing is disabled. Select editable content.') {
      row.outcome='expected-protection-with-generic-error-code';
      row.checks.managedFieldProtected=true;
      row.checks.actionableReasonCode=false;
    }
  }
}
if(process.argv.includes('--audit')) {
  const report=JSON.parse(fs.readFileSync(path.join(output,'results.json'),'utf8'));
  baseline=JSON.parse(fs.readFileSync(path.join(output,'baseline.json'),'utf8'));
  startedAt=report.startedAt; peakActive=report.peakActive; results.push(...report.results);
  auditResults(); saveReport();
  console.log(JSON.stringify(results.reduce((counts,row)=>(counts[row.outcome]=(counts[row.outcome]??0)+1,counts),{})));
} else main().catch(error => { console.error(error.message); process.exitCode = 1; });
