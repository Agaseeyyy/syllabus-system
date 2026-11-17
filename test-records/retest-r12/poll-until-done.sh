#!/bin/zsh
JOB=$1
for i in $(seq 1 180); do
  curl -s -H "Cookie: $(cat /tmp/opencode/retest-r12/cookies.txt)" "http://127.0.0.1:5000/api/v1/ai/generate-syllabus/$JOB" -o /tmp/opencode/retest-r12/polljob-$JOB.json -w "" 
  ST=$(node -e 'try{console.log(require("/tmp/opencode/retest-r12/polljob-'$JOB'.json").status)}catch(e){console.log("unparsed")}')
  if [[ "$ST" == "done" || "$ST" == "failed" ]]; then echo "terminal=$ST after $((i*10))s"; exit 0; fi
  sleep 10
done
echo "timeout"
