async (page) => {
  const fs = require('node:fs');
  const raw = fs.readFileSync('/tmp/opencode/retest-r12/cookies.txt', 'utf8').trim();
  const cookies = raw.split(';').map((s) => {
    const i = s.indexOf('=');
    return { name: s.slice(0, i).trim(), value: s.slice(i + 1).trim(), url: 'http://localhost:3000' };
  });
  const ctx = page.context();
  await ctx.addCookies(cookies);
  return { added: cookies.map((c) => c.name) };
}
