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
  // Only an operation's connected dependency component must be reviewed together.
  // Unrelated cells/blocks can be saved while another component is still pending.
  const pendingIds = new Set(operations.filter(operation => decisions && !reviewed[keyFor(operation.id)]).map(operation => operation.id));
  let expanded;
  do {
    expanded = false;
    for (const operation of operations) for (const prerequisite of operation.dependsOn) {
      if (!operations.some(candidate => candidate.id === prerequisite)) continue;
      if (pendingIds.has(operation.id) !== pendingIds.has(prerequisite)) {
        pendingIds.add(operation.id); pendingIds.add(prerequisite); expanded = true;
      }
    }
  } while (expanded);
  const selected = operations.filter(operation => reviewed[keyFor(operation.id)] !== "reject");
  const execute = stage ? [] : selected.filter(operation => !pendingIds.has(operation.id));
  const chosenIds = new Set(execute.map(operation => operation.id));
  const subset = selectedOperations => ({ ...group,
    authorization: { ...group.authorization, operations: selectedOperations },
    changes: { ...group.changes, values: (group.changes.values ?? []).filter(value => selectedOperations.some(operation => operation.id === value.operationId)) },
  });
  const applied = subset(execute);
  const remaining = stage ? operations : operations.filter(operation => pendingIds.has(operation.id));
  const staged = Boolean(stage || remaining.some(operation => reviewed[keyFor(operation.id)] === "accept"));
  const storedGroup = { ...subset(remaining), metadata: { ...group.metadata, fieldReview: reviewed, fieldReviewStaged: staged },
    authorization: { ...group.authorization, operations: remaining,
      completedOperationIds: [...(group.authorization.completedOperationIds ?? []), ...chosenIds] } };
  return { group: applied, storedGroup, complete: !remaining.length, staged };
}

module.exports = { reviewDocumentOperations };
