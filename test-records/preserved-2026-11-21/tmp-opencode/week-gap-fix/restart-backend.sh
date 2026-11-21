#!/usr/bin/env bash
# Usage: restart-backend.sh <off|on>
set -e
FLAG="$1"
PID=$(ss -ltnp 2>/dev/null | grep ':5000' | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1)
if [ -n "$PID" ]; then kill "$PID" 2>/dev/null || true; fi
for _ in $(seq 1 30); do ss -ltnp 2>/dev/null | grep -q ':5000' || break; sleep 0.2; done
cd /home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend
if [ "$FLAG" = "off" ]; then
  nohup env REFERENCE_WEEK_GAP_DISCOVERY=false node server.js > /tmp/opencode/week-gap-fix/backend-flag-off.log 2>&1 &
else
  nohup node server.js > /tmp/opencode/week-gap-fix/backend-flag-on.log 2>&1 &
fi
for _ in $(seq 1 60); do
  if curl -s -o /dev/null http://127.0.0.1:5000/api/v1/settings; then break; fi
  sleep 0.3
done
echo "backend restarted flag=$FLAG pid=$(ss -ltnp 2>/dev/null | grep ':5000' | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1)"
