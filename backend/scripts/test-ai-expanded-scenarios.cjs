"use strict";
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {cases,K,baseCqi,acceptedCqi}=require('./test-ai-expanded-cases.cjs');
const repo=path.resolve(__dirname,'../..'),api=process.env.QA_API_ROOT||'http://localhost:5000';
const output=path.resolve(process.env.QA_OUTPUT||path.join(repo,'test-results','ai-expanded-50-'+new Date().toISOString().replaceAll(':','-')));
const selected=process.env.QA_CASE_IDS?cases.filter(c=>process.env.QA_CASE_IDS.split(',').includes(c.id)):cases;
const concurrency=Number(process.env.QA_CONCURRENCY||8),sourceId='cmv71gjm70000odseln26thpy',repositoryId='cmu5yx2k00006i3se4mr8w76d',importedSourceId=process.env.QA_IMPORTED_SOURCE_ID||'cmv6xabih00005usew2ktybwd';
let cookie,signingIn,source,repository,importedSource,active=0,peakActive=0;const results=[],startedAt=new Date().toISOString();
fs.mkdirSync(output,{recursive:true});
async function signIn(){signingIn??=(async()=>{const r=await fetch(api+'/api/auth/sign-in/email',{method:'POST',headers:{'content-type':'application/json',origin:'http://localhost:3000'},body:JSON.stringify({email:'qa-instructor@cspc.edu.ph',password:'QAPassword123!'})});if(!r.ok)throw Error('QA sign-in failed '+r.status);cookie=r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');})();try{await signingIn;}finally{signingIn=null;}}
async function request(endpoint,body,method=body===undefined?'GET':'POST'){
 for(let attempt=0;attempt<4;attempt++){
  let response;try{response=await fetch(api+endpoint,{method,headers:{'content-type':'application/json',cookie,origin:'http://localhost:3000'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(90000)});}catch(e){if(method!=='GET'||attempt===3)throw e;await new Promise(r=>setTimeout(r,1000));continue;}
  if(response.status===401){await signIn();continue;}const data=await response.json();if(!response.ok){const error=Error('HTTP '+response.status+': '+JSON.stringify(data).slice(0,1600));error.status=response.status;throw error;}return data;
 }throw Error('Request retries exhausted');
}
function write(name,value){fs.writeFileSync(path.join(output,name),JSON.stringify(value,null,2));}
function save(){const report={corpus:'expanded-user-scenarios-v1',startedAt,recordedAt:new Date().toISOString(),endpoint:api+'/api/v1/ai/generate-syllabus',executionType:'Live model with real apply and repository revision',concurrency,peakActive,total:selected.length,completed:results.length,sourceId,repositoryId,results:[...results].sort((a,b)=>a.id.localeCompare(b.id))};write('results.json',report);fs.writeFileSync(path.join(output,'report.html'),'<!doctype html><meta charset="utf-8"><title>50 expanded SAM scenarios</title><style>body{font:15px/1.5 system-ui;max-width:1120px;margin:35px auto;padding:0 24px;background:#f4f7fa;color:#17212b}header,details{background:white;border:1px solid #d7e0e8;border-radius:10px;padding:20px;margin:15px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:600px;overflow:auto}</style><header><h1>50 expanded SAM scenarios</h1><p>'+results.length+'/'+selected.length+' completed. Real configured LLM, independent drafts, actual proposal acceptance. Previous attempts are preserved in separate timestamped runs.</p></header>'+report.results.map(r=>'<details><summary>'+escape(r.id+' '+r.name+' · '+r.outcome)+'</summary><p>'+escape(r.instruction)+'</p><pre>'+escape(JSON.stringify(r,null,2))+'</pre></details>').join(''));}
function escape(v){return String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');}
async function getDraft(id){return request('/api/v1/syllabus/'+id);}
async function patch(draft,contents){await request('/api/v1/syllabus/'+draft.id,{contents,expectedUpdatedAt:draft.updatedAt},'PATCH');return getDraft(draft.id);}
async function prepare(c){
 let created;
 for(let attempt=0;attempt<10;attempt++){
  const year=crypto.randomInt(3000,9500);
  try{
   if(c.fixture==='repository')created=await request('/api/v1/syllabus/draft?sourceRepositoryId='+repositoryId,{sourceRepositoryId:repositoryId,isRevision:true,academicYear:`${year}-${year+1}`,instruction:c.instruction});
   else {const base=c.fixture==='imported'?importedSource:source;created=await request('/api/v1/syllabus/draft',{courseId:base.courseId,curriculumId:base.curriculumId,templateId:base.template.id,academicYear:`${year}-${year+1}`,semester:base.semester,yearLevel:base.yearLevel,selectedProgramOutcomeIds:base.selectedProgramOutcomeIds,choiceSelections:{...base.choiceSelections,_courseSdgs:c.sdgs||base.choiceSelections?._courseSdgs||[]}});}
   break;
  }catch(error){if(error.status!==409||attempt===9)throw error;}
 }
 let draft=await getDraft(created.resources.id);if(draft.template.id!==source.template.id)throw Error('Settings selected a different template');
 if(c.fixture!=='repository'){
  const base=c.fixture==='imported'?importedSource:source;
  const contents=c.fixture==='fresh'?structuredClone(draft.contents):structuredClone(base.contents);
  // The curriculum description is optional; this is the manual course-detail
  // input an instructor provides before asking SAM to generate a fresh draft.
  if(!contents.course_description?.trim())contents.course_description=source.contents.course_description||'An introduction to computing, hardware, software, data representation, networks, programming concepts, responsible computing, and information technology applications.';
  if(c.fixture!=='fresh'&&c.fixture!=='imported'){
   const archived=JSON.parse(fs.readFileSync(path.join(repo,'test-results/ai-browser-export-verification/baseline.json')));
   contents[K.rubric]=archived.contents[K.rubric];contents[K.cqi]=c.category==='accepted'?acceptedCqi:baseCqi;
   contents[K.lp][0].assessment_tasks='Attendance\nRecitation';contents[K.lp][1].teaching_and_learning_activities='Interactive discussion\nTimeline mapping activity\nVideo viewing and analysis';
  }
  Object.assign(contents,c.seed||{});
  if(c.sdgs){contents._courseSdgIds=c.sdgs;delete contents._courseSdgMapping;contents.sdg_focus=c.sdgs.map(id=>id==='SDG4'?'(4) Quality Education':'(9) Industry, Innovation and Infrastructure').join('; ');}
  draft=await patch(draft,contents);
 }
 write(c.id+'-initial.json',draft);return draft;
}
async function generate(c,draft,instruction=c.instruction,keys=c.keys){
 const response=await request('/api/v1/ai/generate-syllabus',{syllabusId:draft.id,mode:c.mode||'segment',includeKeys:keys,currentContents:draft.contents,contextSections:Object.fromEntries(Object.entries(draft.contents).filter(([key])=>!keys.includes(key))),instruction,withBookLookup:true,standardsRevision:draft.standardsRevision,baseUpdatedAt:draft.updatedAt,requestId:crypto.randomUUID()});
 const stage={instruction,keys,jobId:response.jobId,startedAt:new Date().toISOString()};if(!stage.jobId)throw Error('No server job ID');
 write(c.id+'-'+stage.jobId+'-pending.json',stage);
 const start=Date.now();do{stage.job=await request('/api/v1/ai/generate-syllabus/'+stage.jobId);if(['done','failed'].includes(stage.job.status))break;await new Promise(r=>setTimeout(r,2500));}while(Date.now()-start<15*60000);
 write(c.id+'-'+stage.jobId+'-job.json',stage);return stage;
}
function proposal(stage){return stage.job.result?.proposal||stage.job.proposal;}
function clarified(stage){return stage.job.requiresClarification||stage.job.result?.requiresClarification||proposal(stage)?.requiresClarification;}
async function apply(draft,stage){const p=proposal(stage);if(!p?.groups?.length)throw Error('Completed generation has no applicable server proposal');const receipt=await request('/api/v1/syllabus/'+draft.id+'/ai-updates/'+p.proposalId+'/apply',{groupIds:p.groups.map(g=>g.id)});return {receipt,draft:await getDraft(draft.id)};}
function comparable(value){if(Array.isArray(value))return value.map(comparable);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k])=>!['_sdgMapping','_sdgIds'].includes(k)).map(([k,v])=>[k,comparable(v)]));return value;}
function check(row,name,passed){row.checks[name]=Boolean(passed);}
async function run(c){active++;peakActive=Math.max(active,peakActive);const start=Date.now();const row={id:c.id,originalId:c.id,name:c.name,category:c.category,instruction:c.instruction,keys:c.keys,expected:c.expected|| (c.staleApply?'stale-apply-rejection':'generated-and-applied-with-preservation'),checks:{},stages:[]};
 try{
  let draft=await prepare(c);row.fixtureId=draft.id;row.fixtureNote=c.fixture==='repository'?'Actual repository revision endpoint, current settings template, copied source content.':c.fixture==='fresh'?'New blank draft from the creation endpoint; only required course description entered.':c.fixture==='imported'?'Isolated draft cloned from the existing imported ITA 315 DOCX syllabus; original imported draft is read-only.':'Independent populated QA draft with disclosed text/rubric fixtures.';
  if(c.fixture==='repository'){check(row,'Repository revision retained its source',draft.contents._revisionMeta?.sourceRepositoryId===repositoryId);check(row,'Repository revision retained the instruction',draft.contents._revisionMeta?.instruction===c.instruction);}
  if(c.category==='accepted'&&!c.noSetup){const setup=await generate({...c,mode:'segment'},draft,c.setupInstruction);row.stages.push(setup);if(setup.job.status!=='done'||clarified(setup))throw Error('Setup generation did not produce a proposal: '+(setup.job.error||proposal(setup)?.clarificationPrompt));const accepted=await apply(draft,setup);row.setupReceipt=accepted.receipt;draft=accepted.draft;check(row,'Setup proposal genuinely accepted',Boolean(accepted.receipt));write(c.id+'-accepted-setup.json',draft);
   if(c.id==='E025'){const D=require('../src/modules/ai/generation/operation-document');const items=D.descendants(D.parse(draft.contents[K.cqi]),'li');check(row,'Setup appended a separate list item',items.length===6&&items.some(item=>D.textOf(item)==='Validate computing claims.'));if(!row.checks['Setup appended a separate list item'])throw Error('Setup put requested item inside an existing list item instead of adding one.');}
   if(c.manualUnrelated){const next=structuredClone(draft.contents);next[K.lp][0].assessment_tasks='Manual evidence note retained.';draft=await patch(draft,next);}
  }
  const before=draft;write(c.id+'-before.json',before);const stage=await generate(c,before);row.stages.push(stage);row.jobId=stage.jobId;row.job=stage.job;
  const p=proposal(stage);
  if(c.expected==='policy'||c.expected==='clarification'){
   const rejected=c.validateRefusal?c.validateRefusal(stage):stage.job.status==='failed'&&['UNSUPPORTED_OPERATION','CONSTRAINT_VIOLATION'].includes(stage.job.reasonCode);
   const ok=c.expected==='clarification'?Boolean(clarified(stage)):Boolean(rejected);
   check(row,'Expected explicit clarification or capability rejection',ok);const after=await getDraft(draft.id);check(row,'Refusal left the draft unchanged',same(after.contents,before.contents)&&after.updatedAt===before.updatedAt);row.outcome=ok?'expected-'+c.expected:'unexpected-generation-outcome';row.message=stage.job.error||p?.clarificationPrompt||stage.job.result?.clarificationPrompt;
  }else if(stage.job.status==='done'&&!clarified(stage)){
   const suggestion=stage.job.result?.suggestion||{};const candidate={...before.contents,...suggestion};
   if(c.mergeSparseRows){for(const key of c.keys){const proposed=suggestion[key],current=before.contents[key];if(Array.isArray(proposed)&&Array.isArray(current)&&proposed.length===current.length)candidate[key]=proposed.map((row,index)=>({...current[index],...row}));}}
   check(row,'Validated server proposal exists',Boolean(p?.proposalId&&p.groups?.length&&!p.validationErrors?.length));
   check(row,'Proposal stays in selected sections',p?.groups?.every(g=>c.keys.includes(g.targetSection)));
   check(row,'Unselected sections unchanged in suggestion',Object.entries(suggestion).every(([key,value])=>c.keys.includes(key)||same(value,before.contents[key])));
   if(c.validate)check(row,'Requested content and preservation assertions',await c.validate(before.contents,candidate));
   row.suggestion=suggestion;
   if(c.staleApply){const manual=structuredClone(before.contents);manual[K.cqi]='<p>Manual computing review wins.</p><p>Keep this evidence log.</p>';const changed=await patch(before,manual);let status;try{await apply(changed,stage);}catch(e){status=e.status;row.message=e.message;}check(row,'Stale proposal apply rejected with 409',status===409);const after=await getDraft(draft.id);check(row,'Manual edit preserved after stale apply',same(after.contents,changed.contents)&&after.updatedAt===changed.updatedAt);row.outcome=Object.values(row.checks).every(Boolean)?'expected-stale-rejection':'content-or-apply-failed';write(c.id+'-after.json',after);
   }else if(Object.values(row.checks).every(Boolean)){
    const accepted=await apply(before,stage);row.receipt=accepted.receipt;
    check(row,'Applied content matches proposal or validated SDG canonicalization',c.keys.every(key=>{
     let actual=accepted.draft.contents[key];const expected=candidate[key];
     if(c.fixture==='fresh'&&Array.isArray(actual)&&Array.isArray(expected)){
      const ids=actual.map(row=>row._rowId).filter(Boolean);
      if(new Set(ids).size!==ids.length)return false;
      actual=actual.map((row,index)=>{const copy={...row};if(!expected[index]?._rowId)delete copy._rowId;return copy;});
     }
     if(c.sdgs&&key===K.lp){
      const adjusted=actual.map((r,i)=>({...r,content_area:expected[i]?.content_area}));
      return same(comparable(adjusted),comparable(expected))&&actual.every(r=>{let ids;try{ids=JSON.parse(r._sdgIds||'[]');}catch{return false;}return ids.every(id=>c.sdgs.includes(id));});
     }
     return same(comparable(actual),comparable(expected));
    }));
    check(row,'Unselected content preserved after apply',Object.keys(before.contents).filter(key=>!c.keys.includes(key)).every(key=>same(comparable(accepted.draft.contents[key]),comparable(before.contents[key]))));
    if(c.validate)check(row,'Content assertions pass after reload',await c.validate(before.contents,accepted.draft.contents));
    if(c.repeatApply){const repeated=await apply(accepted.draft,stage);check(row,'Repeated acceptance adds nothing and keeps version',same(repeated.draft.contents,accepted.draft.contents)&&repeated.draft.updatedAt===accepted.draft.updatedAt);row.repeatReceipt=repeated.receipt;}
    write(c.id+'-after.json',accepted.draft);row.outcome=Object.values(row.checks).every(Boolean)?'generated-and-applied-checked':'content-or-apply-failed';
   }else row.outcome='content-check-failed';
  }else{row.outcome=clarified(stage)?'unexpected-clarification':stage.job.status==='failed'?'server-rejected-or-failed':'polling-deadline';row.message=stage.job.error||p?.clarificationPrompt||stage.job.result?.clarificationPrompt;}
 }catch(e){row.outcome='request-or-apply-error';row.message=e.message;row.httpStatus=e.status;}
 finally{active--;row.seconds=Number(((Date.now()-start)/1000).toFixed(1));results.push(row);save();console.log(JSON.stringify({id:row.id,name:row.name,outcome:row.outcome,failedChecks:Object.entries(row.checks).filter(([,v])=>!v).map(([k])=>k),message:row.message?.slice(0,200),completed:results.length,total:selected.length}));}
}
(async()=>{await signIn();source=await getDraft(sourceId);repository=await request('/api/v1/repository/'+repositoryId);write('source-before.json',source);write('repository-before.json',repository);if(selected.some(c=>c.fixture==='imported')){importedSource=await getDraft(importedSourceId);write('imported-source-before.json',importedSource);if(importedSource.template?.id!==source.template?.id)throw Error('Imported source does not use the current settings template');}write('manifest.json',selected.map(({validate,...c})=>c));console.log(JSON.stringify({event:'launch',total:selected.length,concurrency,report:path.join(output,'report.html')}));let next=0;await Promise.all(Array.from({length:Math.min(concurrency,selected.length)},async()=>{while(next<selected.length)await run(selected[next++]);}));const sourceAfter=await getDraft(sourceId),repoAfter=await request('/api/v1/repository/'+repositoryId),persistence={sourceContentsUnchanged:same(source.contents,sourceAfter.contents),sourceVersionUnchanged:source.updatedAt===sourceAfter.updatedAt,repositoryContentsUnchanged:same(repository.contents,repoAfter.contents),repositoryUnchanged:same({...repository,instructors:[...repository.instructors].sort((a,b)=>a.id.localeCompare(b.id))},{...repoAfter,instructors:[...repoAfter.instructors].sort((a,b)=>a.id.localeCompare(b.id))})};if(importedSource){const importedAfter=await getDraft(importedSourceId);persistence.importedSourceContentsUnchanged=same(importedSource.contents,importedAfter.contents);persistence.importedSourceVersionUnchanged=importedSource.updatedAt===importedAfter.updatedAt;}write('persistence-check.json',persistence);save();console.log(JSON.stringify({event:'complete',completed:results.length,total:selected.length,report:path.join(output,'report.html'),persistence}));})().catch(e=>{console.error(e.stack);process.exitCode=1;});
