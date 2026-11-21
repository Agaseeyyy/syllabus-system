cd /home/ubuntu/projects/syllabus-system
export PATH=/home/ubuntu/.nvm/versions/node/v22.23.4/bin:/home/ubuntu/.local/share/pnpm/bin:$PATH
echo "--- HEAD ---"
git rev-parse HEAD
echo "--- PM2 ---"
pm2 list
echo "--- HEALTHZ ---"
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5000/api/v1/book-lookup/healthz
echo "--- LAST DEPLOY LOG LINES ---"
ls -1t /home/ubuntu/projects/syllabus-system/*.log 2>/dev/null | head -3
