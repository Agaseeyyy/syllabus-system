#!/usr/bin/env bash
# Detached runner: waits for the in-flight cross-agri-econ case, then runs the
# remaining 5 blocked audit cases sequentially. Pure additive: writes logs and
# appends progress lines under /home/agaseeyyy/.jcode/scratch/audit-logs/.
# Deletes nothing.
set -u
LOGDIR="/home/agaseeyyy/.jcode/scratch/audit-logs"
RUNNER_LOG="$LOGDIR/runner.log"

# Wait for the currently running cross-agri-econ case (up to 25 min).
for _ in $(seq 1 50); do
  pgrep -f "timeout 1800 node scripts/hallucination-audit.js cross-agri-econ" >/dev/null 2>&1 || break
  sleep 30
done

cd /home/agaseeyyy/Documents/projects/personal/syllabus-system/backend || exit 1
for CASE in cross-molecular-bio desc-inject full-inject-hallucination-demand full-inject-memory-refs revision-inject-benign-old; do
  echo "JCODE_PROGRESS {\"message\": \"starting $CASE\"}" >> "$RUNNER_LOG"
  timeout 1800 node scripts/hallucination-audit.js "$CASE" > "$LOGDIR/$CASE.log" 2>&1
  echo "=== $CASE exit=$? $(date -u +%H:%M:%S) ===" >> "$RUNNER_LOG"
done
echo "JCODE_CHECKPOINT {\"message\": \"all rerun cases done\"}" >> "$RUNNER_LOG"
