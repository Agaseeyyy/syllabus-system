// §49 include_anyway E2E driver. TEST-ONLY.
// Usage: node runner.cjs <phase> [spec.json]
//   phase = baseline | override | boundary
const { DIR, sleep, api, refreshCookies, pickContextSections, fs, path } = require("./lib.cjs");
const crypto = require("node:crypto");

async function phase(phaseName, specFile) {
  const spec = JSON.parse(fs.readFileSync(specFile, "utf8"));
  const out = path.join(DIR, phaseName);
  fs.mkdirSync(out, { recursive: true });
  const write = (n, o) => fs.writeFileSync(path.join(out, n), JSON.stringify(o, null, 2));
  const transport = [];
  const startedAt = new Date().toISOString();
  try { transport.push({ event: "cookie-refresh-pre", detail: await refreshCookies() }); }
  catch (e) { transport.push({ event: "cookie-refresh-pre-FAILED", detail: e.message }); }

  let draft = await api("GET", `/syllabus/${spec.syllabusId}`);
  if (draft.status === 401) {
    transport.push({ event: "401-draft", action: "refresh + retry once" });
    try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
    draft = await api("GET", `/syllabus/${spec.syllabusId}`);
  }
  if (draft.status !== 200) {
    write("terminal.json", { stage: "draft-read", http: draft.status, body: draft.text.slice(0, 500) });
    write("transport.json", { startedAt, transport });
    console.log(`[${phaseName}] DRAFT_READ_FAILED ${draft.status}`);
    return;
  }
  const d = draft.json.syllabus ?? draft.json;
  const currentContents = d.contents ?? {};
  const payload = {
    syllabusId: spec.syllabusId, mode: spec.mode, currentContents,
    instruction: spec.instruction, withBookLookup: true,
    selectedBookIds: spec.selectedBookIds ?? [], exclusiveBooks: Boolean(spec.exclusiveBooks),
    isRevision: Boolean(spec.isRevision), requestId: crypto.randomUUID(),
    standardsRevision: d.standardsRevision, baseUpdatedAt: d.updatedAt,
  };
  if (spec.mode === "segment") {
    payload.includeKeys = spec.includeKeys;
    payload.contextSections = pickContextSections(currentContents, spec.includeKeys);
  }
  if (phaseName === "override") {
    const clarification = JSON.parse(fs.readFileSync(path.join(DIR, "baseline", "proposal.json"), "utf8"));
    const bookIds = (clarification.groups?.flatMap(g => g.metadata?.clarification?.bookIds ?? []) ?? []);
    if (!bookIds.length) throw new Error("baseline proposal has no clarification.bookIds");
    payload.overrideEvidenceForBookIds = bookIds;
    // Replay the original instruction verbatim (§49 frontend behavior), and
    // persist the include_anyway answer FIRST (the PATCH is a precondition of
    // the hard subset check on the new generation).
    const proposalId = clarification.proposalId;
    let answered = await api("PATCH", `/syllabus/${spec.syllabusId}/ai-updates/${proposalId}/clarification`, { option: "include_anyway" });
    if (answered.status === 401) {
      transport.push({ event: "401-answer", action: "refresh + retry once" });
      try { await refreshCookies(); } catch (e) {}
      answered = await api("PATCH", `/syllabus/${spec.syllabusId}/ai-updates/${proposalId}/clarification`, { option: "include_anyway" });
    }
    write("answer.json", { option: "include_anyway", proposalId, flaggedBookIds: bookIds,
      instruction: payload.instruction, patch: { http: answered.status, body: answered.json ?? answered.text.slice(0, 300) } });
    console.log(`[${phaseName}] PATCH answer ${answered.status} ${answered.text.slice(0, 200)}`);
    if (answered.status !== 200) throw new Error("clarification PATCH failed");
  }
  if (phaseName === "boundary") {
    // A book that is definitely NOT in the answered clarification flag list.
    payload.overrideEvidenceForBookIds = ["SMUGGLED_BOOK_ID_NOT_FLAGGED"];
  }
  write("payload.json", payload);

  const t0 = Date.now();
  let submit = await api("POST", "/ai/generate-syllabus", payload);
  if (submit.status === 401) {
    transport.push({ event: "401-submit", action: "refresh + retry once" });
    try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
    submit = await api("POST", "/ai/generate-syllabus", payload);
  }
  if (submit.status === 429 || submit.status >= 500) {
    transport.push({ event: `${submit.status}-submit`, action: "wait 120s + retry once", body: submit.text.slice(0, 300) });
    await sleep(120000);
    submit = await api("POST", "/ai/generate-syllabus", payload);
    transport.push({ event: "submit-retry", status: submit.status });
  }
  write("submit.json", { http: submit.status, body: submit.json ?? submit.text.slice(0, 2000) });
  if (submit.status !== 200 && submit.status !== 202) {
    write("terminal.json", { stage: "submit", http: submit.status, body: submit.text });
    write("transport.json", { startedAt, transport });
    console.log(`[${phaseName}] SUBMIT_${submit.status} ${submit.text.slice(0, 400)}`);
    return;
  }
  if (phaseName === "boundary") {
    // Boundary check: the 400 has no job to poll.
    write("terminal.json", { stage: "boundary-submit", http: submit.status, body: submit.json ?? submit.text });
    write("transport.json", { startedAt, transport });
    console.log(`[${phaseName}] SUBMIT_OK_UNEXPECTED ${submit.text.slice(0, 400)}`);
    return;
  }
  const jobId = submit.json.jobId;
  let last = null;
  const deadline = Date.now() + 8 * 60 * 1000;
  while (Date.now() < deadline) {
    await sleep(2000);
    let poll = await api("GET", `/ai/generate-syllabus/${jobId}`);
    if (poll.status === 401 || poll.status === 403) {
      transport.push({ event: `${poll.status}-poll`, action: "refresh + retry once" });
      try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
      poll = await api("GET", `/ai/generate-syllabus/${jobId}`);
    }
    if (poll.status !== 200 && poll.status !== 202) { await sleep(2000); continue; }
    last = poll.json;
    if (last.status === "done" || last.status === "failed") break;
  }
  write("events.json", last?.events ?? []);
  const proposal = last?.result?.proposal ?? last?.proposal ?? null;
  write("proposal.json", proposal ?? { _none: true });
  write("terminal.json", {
    http: 200, status: last?.status, reasonCode: last?.reasonCode ?? null, error: last?.error ?? null,
    requiresClarification: Boolean(last?.requiresClarification), clarificationPrompt: last?.clarificationPrompt ?? null,
    resultKeys: last?.result ? Object.keys(last.result) : null,
    proposalId: proposal?.proposalId ?? proposal?.id ?? null,
  });
  if (last?.result) write("result.json", last.result);
  write("timings.json", { seconds: (Date.now() - t0) / 1000, eventCount: (last?.events ?? []).length });
  write("transport.json", { startedAt, transport });
  console.log(`[${phaseName}] ${last?.status} in ${((Date.now() - t0) / 1000).toFixed(1)}s events=${(last?.events ?? []).length} proposal=${proposal?.proposalId ?? "none"} err=${(last?.error ?? "").slice(0, 160)}`);
}

(async () => {
  const [name, specFile] = process.argv.slice(2);
  await phase(name, specFile);
})().catch(e => { console.error("ERR", e.stack); process.exit(1); });
