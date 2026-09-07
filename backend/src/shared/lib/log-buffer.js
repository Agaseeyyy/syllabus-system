// Capture console output in memory for the administrator log viewer.
const logs = [];
const origLog = console.log;
const origError = console.error;
const origWarn = console.warn;

function push(level, args) {
  const msg = args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ');
  logs.push({ ts: new Date().toISOString(), level, msg });
  if (logs.length > 1000) logs.shift();
}

console.log = (...args) => { push('log', args); origLog(...args); };
console.error = (...args) => { push('error', args); origError(...args); };
console.warn = (...args) => { push('warn', args); origWarn(...args); };

function getLogs(limit = 200) {
  return logs.slice(-limit);
}

module.exports = { getLogs, logs };
