"use strict";

// One phase of a split request: the bounded engine working the sections it owns.
//
// A request served by two engines must not lose the work the other engine
// finished. When this phase fails for a reason that is not a genuine ambiguity,
// the caller continues with an empty group list and reports what went unfulfilled
// — the same shape instructors already see when they accept part of a proposal.
// A clarification still aborts, because the request itself needs an answer.
async function runBoundedPhase({ runPhase, sections, onEvent }) {
  const label = JSON.stringify(sections);
  let groups;
  try {
    groups = (await runPhase())?.groups ?? [];
  } catch (error) {
    if (error?.requiresClarification || error?.reasonCode === "AMBIGUOUS_TARGET") throw error;
    const reason = String(error?.message ?? "The bounded edit could not be validated.").slice(0, 400);
    console.info(`[ai.multi-engine] bounded phase failed for ${label}: ${reason}`);
    onEvent?.("partial_result", `Skipped ${sections.join(", ")}: ${reason} The rest of the request is still proposed for review.`);
    return { groups: [], failure: { phase: "bounded_ops", sections: [...sections], reason } };
  }
  if (groups.length === 0) {
    // The instructor asked for work on these sections and nothing was planned
    // for them. Reporting an empty phase as success is how a dropped facet hid.
    const reason = "No edit could be planned for this section within the limits this request sets.";
    console.info(`[ai.multi-engine] bounded phase planned nothing for ${label}`);
    onEvent?.("partial_result", `Skipped ${sections.join(", ")}: ${reason} The rest of the request is still proposed for review.`);
    return { groups: [], failure: { phase: "bounded_ops", sections: [...sections], reason } };
  }
  return { groups, failure: null };
}

module.exports = { runBoundedPhase };
