#!/bin/bash
# Usage: restart-backend.sh off|on
set -e
cd /home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend
FLAG="$1"
if [ "$FLAG" = "on" ]; then
  ENVSET="REFERENCE_WEEK_GAP_DISCOVERY=true"
  LOG=/tmp/opencode/weekgap-parallel/backend-B.log
else
  ENVSET="REFERENCE_WEEK_GAP_DISCOVERY=false"
  LOG=/tmp/opencode/weekgap-parallel/backend-A.log
fi
OLD=$(pgrep -f '^node server.js$' || true)
echo "killing old backend pids: ${OLD:-none}"
[ -n "$OLD" ] && kill $OLD || true
for i in $(seq 1 20); do
  pgrep -f '^node server.js$' >/dev/null 2>&1 || break
  sleep 0.5
done
nohup env $ENVSET node server.js > "$LOG" 2>&1 &
NEWPID=$!
echo "started backend pid=$NEWPID flag=$FLAG log=$LOG"
for i in $(seq 1 40); do
  CODE=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:5000/api/v1/book-lookup/healthz 2>/dev/null || true)
  [ "$CODE" = "200" ] && { echo "healthz 200 after ${i} tries"; break; }
  sleep 0.5
done
echo "flag env of new process:"
tr '\0' '\n' < /proc/$NEWPID/environ 2>/dev/null | grep REFERENCE_WEEK_GAP_DISCOVERY || echo "(not readable)"
