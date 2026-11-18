// §51 deterministic formatting live replay driver (TEST-ONLY).
// Usage: node runner.cjs <tag> <spec.json> [bookId]
const { DIR, sleep, api, refreshCookies, pickContextSections, fs, path } = require("./lib.cjs");
const crypto = require("node:crypto");

async function run(tag, specFile, bookId) {
  const spec = JSON.parse(fs.readFileSync(specFile, "utf8"));
  const out = path.join(DIR, "runs", tag);
  fs.mkdirSync(out, { recursive: true });
  const write = (n, o) => fs.writeFileSync(path.join(out, n), JSON.stringify(o, null, 2));
  const transport = [];
  const startedAt = new Date().toISOString();
  try { transport.push({ event: "cookie-refresh-pre", detail: await refreshCookies() }); }
  catch (e) { transport.push({ event: "cookie-refresh-pre-FAILED", detail: e.message }); }

  let draft = await api("GET", `/syllabus/${spec.syllabusId}`);
  if (draft.status === 401 || draft.status === 403) {
    transport.push({ event: `${draft.status}-draft`, action: "refresh + retry once" });
    try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
    draft = await api("GET", `/syllabus/${spec.syllabusId}`);
  }
  if (draft.status !== 200) {
    write("terminal.json", { stage: "draft-read", http: draft.status, body: draft.text.slice(0, 500) });
    write("transport.json", { startedAt, transport });
    console.log(`[${tag}] DRAFT_READ_FAILED ${draft.status}`);
    return;
  }
  const d = draft.json.syllabus ?? draft.json;
  const currentContents = d.contents ?? {};
  // Baseline cell BEFORE this run — used to prove untouched categories survive.
  write("cell-before.json", { syllabusId: spec.syllabusId, text: currentContents.suggested_additional_references ?? null });

  const selectedBookIds = bookId ? [bookId] : (spec.selectedBookIds ?? []);
  const payload = {
    syllabusId: spec.syllabusId, mode: spec.mode, currentContents,
    instruction: spec.instruction, withBookLookup: true,
    selectedBookIds, exclusiveBooks: Boolean(spec.exclusiveBooks),
    isRevision: Boolean(spec.isRevision), requestId: crypto.randomUUID(),
    standardsRevision: d.standardsRevision, baseUpdatedAt: d.updatedAt,
  };
  if (spec.mode === "segment") {
    payload.includeKeys = spec.includeKeys;
    payload.contextSections = pickContextSections(currentContents, spec.includeKeys);
  }
  write("payload.json", payload);

  const t0 = Date.now();
  let submit = await api("POST", "/ai/generate-syllabus", payload);
  if (submit.status === 401 || submit.status === 403) {
    transport.push({ event: `${submit.status}-submit`, action: "refresh + retry once" });
    try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
    submit = await api("POST", "/ai/generate-syllabus", payload);
  }
  if (submit.status === 429 || submit.status >= 500) {
    transport.push({ event: `${submit.status}-submit`, action: "wait 60s + retry once", body: submit.text.slice(0, 300) });
    await sleep(60000);
    submit = await api("POST", "/ai/generate-syllabus", payload);
    transport.push({ event: "submit-retry", status: submit.status });
  }
  write("submit.json", { http: submit.status, body: submit.json ?? submit.text.slice(0, 2000) });
  if (submit.status !== 200 && submit.status !== 202) {
    write("terminal.json", { stage: "submit", http: submit.status, body: submit.text });
    write("transport.json", { startedAt, transport });
    console.log(`[${tag}] SUBMIT_${submit.status} ${submit.text.slice(0, 400)}`);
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
    http: 200, jobId, status: last?.status, reasonCode: last?.reasonCode ?? null, error: last?.error ?? null,
    requiresClarification: Boolean(last?.requiresClarification), clarificationPrompt: last?.clarificationPrompt ?? null,
    resultKeys: last?.result ? Object.keys(last.result) : null,
    proposalId: proposal?.proposalId ?? proposal?.id ?? null,
  });
  if (last?.result) write("result.json", last.result);
  write("timings.json", { seconds: (Date.now() - t0) / 1000, eventCount: (last?.events ?? []).length });
  write("transport.json", { startedAt, transport });

  // Proposed cell. Proposal groups carry `values` keyed by section; the
  // renderer also exposes rendered content on the proposal object.
  const groups = proposal?.groups ?? [];
  const rawCell = (() => {
    for (const g of groups) {
      const v = g?.values ?? g?.changes?.values ?? {};
      if (typeof v === "string") return v;
      if (typeof v?.suggested_additional_references === "string") return v.suggested_additional_references;
      if (typeof v?.text === "string" && g?.targetSection === "suggested_additional_references") return v.text;
    }
    return null;
  })();
  write("cell-proposed.json", { source: "proposal.groups", text: rawCell });
  console.log(`[${tag}] ${last?.status} in ${((Date.now() - t0) / 1000).toFixed(1)}s events=${(last?.events ?? []).length} proposal=${proposal?.proposalId ?? "none"} cell=${rawCell ? rawCell.length : "NONE"} err=${(last?.error ?? "").slice(0, 160)}`);
}

(async () => {
  const [tag, specFile, bookId] = process.argv.slice(2);
  await run(tag, specFile, bookId);
})().catch(e => { console.error("ERR", e.stack); process.exit(1); });
