const fs = require('fs');
const p = './tmp_agents.json';
const id = '7d39de3d-0c3b-4661-ac40-42bd53383965';
let raw = fs.readFileSync(p, 'utf8');
// Remove control characters except tab(9), LF(10), CR(13), space(32)
raw = raw.split('').filter(c => {
  const code = c.charCodeAt(0);
  return code >= 32 || code === 9 || code === 10 || code === 13;
}).join('');
// Ensure starts with '['
const firstBracket = raw.indexOf('[');
if (firstBracket > 0) raw = raw.slice(firstBracket);
let data;
try {
  data = JSON.parse(raw);
} catch (err) {
  console.error('Still failed to parse tmp_agents.json:', err.message);
  process.exit(2);
}
let found = false;
for (const a of data) {
  if (a.id === id) {
    a.adapterConfig = a.adapterConfig || {};
    a.adapterConfig.env = {
      NEXT_PUBLIC_SUPABASE_URL: '$secret:dewey_supabase_url',
      SUPABASE_SERVICE_ROLE_KEY: '$secret:dewey_supabase_service_role_key',
    };
    found = true;
    break;
  }
}
if (!found) {
  console.error('Agent not found:', id);
  process.exit(2);
}
fs.writeFileSync(p, JSON.stringify(data, null, 2), 'utf8');
console.log('cleaned and patched tmp_agents.json for Dewey');
