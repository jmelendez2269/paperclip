const fs = require('fs');
const p = 'c:/Projects/paperclip/tmp_agents.json';
let s = fs.readFileSync(p, 'utf8');
const oldSeq = '"instructionsBundleMode":"managed"},"env":';
if(s.indexOf(oldSeq) === -1){ console.error('sequence not found'); process.exit(2); }
const newSeq = '"instructionsBundleMode":"managed","env":';
s = s.replace(oldSeq, newSeq);
fs.writeFileSync(p, s, 'utf8');
console.log('fixed');
