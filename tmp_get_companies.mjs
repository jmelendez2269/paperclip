import fs from 'node:fs';
import { execSync } from 'node:child_process';

try {
  const output = execSync('pnpm paperclipai company list --json', { encoding: 'utf8' });
  const jsonStart = output.indexOf('[');
  if (jsonStart === -1) {
    console.error('No JSON found in output');
    process.exit(1);
  }
  const jsonStr = output.slice(jsonStart);
  fs.writeFileSync('clean_companies.json', jsonStr);
  console.log('Wrote to clean_companies.json');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
