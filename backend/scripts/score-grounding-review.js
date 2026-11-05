"use strict";

// Score only independently reviewed cases; missing labels are never negatives.
function scoreGroundingReview(review, predictions) {
  if (!Array.isArray(review?.cases) || !Array.isArray(predictions?.cases)) throw new Error("Both inputs must contain a cases array");
  const byId = new Map();
  for (const item of predictions.cases) {
    if (!item.caseId || byId.has(item.caseId)) throw new Error("Prediction IDs must be unique and nonempty");
    if (!["supported", "partial", "unsupported", "unavailable"].includes(item.verdict)) throw new Error(`Invalid verdict for ${item.caseId}`);
    byId.set(item.caseId, item.verdict);
  }
  const counts = { judged: 0, unjudged: 0, cannotJudge: 0, missingPrediction: 0, acceptedSuitable: 0, acceptedUnsuitable: 0, rejectedSuitable: 0, rejectedUnsuitable: 0, predictionUnavailable: 0 };
  const seen = new Set();
  for (const item of review.cases) {
    if (!item.caseId || seen.has(item.caseId)) throw new Error("Review IDs must be unique and nonempty");
    seen.add(item.caseId);
    const label = item.facultyLabel;
    if (label == null) { counts.unjudged++; continue; }
    if (!["supported", "partial", "unsupported", "unavailable"].includes(label)) throw new Error(`Invalid faculty label for ${item.caseId}`);
    if (label === "unavailable") { counts.cannotJudge++; continue; }
    counts.judged++;
    const verdict = byId.get(item.caseId);
    if (!verdict) { counts.missingPrediction++; continue; }
    if (verdict === "unavailable") { counts.predictionUnavailable++; continue; }
    const accepted = verdict === "supported";
    const suitable = label === "supported";
    counts[accepted ? suitable ? "acceptedSuitable" : "acceptedUnsuitable" : suitable ? "rejectedSuitable" : "rejectedUnsuitable"]++;
  }
  for (const caseId of byId.keys()) if (!seen.has(caseId)) throw new Error(`Prediction has no review case: ${caseId}`);
  const ratio = (numerator, denominator) => denominator ? numerator / denominator : null;
  return { counts, selectedPrecision: ratio(counts.acceptedSuitable, counts.acceptedSuitable + counts.acceptedUnsuitable), falseAcceptAmongUnsuitable: ratio(counts.acceptedUnsuitable, counts.acceptedUnsuitable + counts.rejectedUnsuitable), falseRejectAmongSuitable: ratio(counts.rejectedSuitable, counts.acceptedSuitable + counts.rejectedSuitable) };
}

if (require.main === module) {
  const fs = require("node:fs");
  try {
    if (process.argv.length !== 4) throw new Error("Usage: node score-grounding-review.js REVIEW.json PREDICTIONS.json");
    const review = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
    const predictions = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
    console.log(JSON.stringify(scoreGroundingReview(review, predictions), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}

module.exports = { scoreGroundingReview };
