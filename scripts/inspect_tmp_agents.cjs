const fs = require('fs');
const p = './tmp_agents.json';
const raw = fs.readFileSync(p, 'utf8');
const pos = 14900;
console.log('file length', raw.length);
const start = Math.max(0, pos - 200);
const end = Math.min(raw.length, pos + 200);
const snippet = raw.slice(start, end);
console.log('context:', snippet);
for (let i = 0; i < snippet.length; i++) {
	const ch = snippet[i];
	const code = ch.charCodeAt(0);
	if (code < 32 && code !== 9 && code !== 10 && code !== 13) {
		console.log('non-printable at idx', start + i, 'char ->', JSON.stringify(ch), 'code', code);
	}
}
console.log('--- dump codes around error ---');
console.log(snippet.split('').map((c, i) => `${start + i}:${c.charCodeAt(0)}`).join(' '));
