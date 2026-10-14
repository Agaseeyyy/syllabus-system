"use strict";

const { AppError } = require("../../../shared/utils/AppError");

function reviewDocumentOperations({ group, decisions, stage = false }) {
  const operations = group.authorization.operations;
  const reviewed = { ...group.metadata?.fieldReview };
  const keyFor = id => JSON.stringify([0, id]);
  const seen = new Set();
  for (const decision of decisions ?? []) {
    if (decision.rowIndex !== 0 || !operations.some(operation => operation.id === decision.field) || seen.has(decision.field)) {
      throw new AppError("Select a unique operation from this saved proposal.", 400);
    }
    seen.add(decision.field);
    const key = keyFor(decision.field);
    if (reviewed[key] && reviewed[key] !== decision.decision) throw new AppError("This operation has already been reviewed.", 409);
    reviewed[key] = decision.decision;
  }
  // Rejecting a prerequisite also rejects edits that require its result.
  for (const operation of operations) {
    if (operation.dependsOn.some(id => reviewed[keyFor(id)] === "reject")) reviewed[keyFor(operation.id)] = "reject";
  }
  const staged = Boolean(stage || operations.some(operation => operation.dependsOn.length) || group.metadata?.fieldReviewStaged);
  const complete = !stage && (!decisions || operations.every(operation => reviewed[keyFor(operation.id)]));
  const selected = operations.filter(operation => reviewed[keyFor(operation.id)] !== "reject" &&
    (!decisions || reviewed[keyFor(operation.id)] === "accept"));
  const execute = staged && !complete ? [] : selected;
  const chosenIds = new Set(execute.map(operation => operation.id));
  const subset = selectedOperations => ({ ...group,
    authorization: { ...group.authorization, operations: selectedOperations },
    changes: { ...group.changes, values: (group.changes.values ?? []).filter(value => selectedOperations.some(operation => operation.id === value.operationId)) },
  });
  const applied = subset(execute);
  const remaining = staged && !complete ? operations : operations.filter(operation => !chosenIds.has(operation.id) && !reviewed[keyFor(operation.id)]);
  const storedGroup = { ...subset(remaining), metadata: { ...group.metadata, fieldReview: reviewed, fieldReviewStaged: staged },
    authorization: { ...group.authorization, operations: remaining,
      completedOperationIds: [...(group.authorization.completedOperationIds ?? []), ...chosenIds] } };
  return { group: applied, storedGroup, complete: complete || !remaining.length, staged: staged && !complete };
}

module.exports = { reviewDocumentOperations };
