import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));

// Scan tracked text only. Never print source lines or secret values.
const files = [...new Set([...execFileSync('git', ['ls-files', '-z'], {encoding:'utf8'}).split('\0'), ...execFileSync('git', ['ls-files', '--others', '--exclude-standard', '-z'], {encoding:'utf8'}).split('\0')])].filter(Boolean);
const exceptions = JSON.parse(fs.readFileSync('scripts/brand-exceptions.json','utf8'));
const rows = [];
const failures = [];
for (const file of files) {
  if (file === 'scripts/brand-exceptions.json' || file.startsWith('output/') || /\.(pdf|mp4|png|jpg|zip|woff2?)$/i.test(file)) continue;
  const buffer = fs.readFileSync(file);
  if (buffer.includes(0)) continue;
  buffer.toString('utf8').split(/\r?\n/).forEach((line, index) => {
    const matches = line.match(/proof[\s_-]*path/gi);
    if (!matches) return;
    const category = /https?:\/\/|arn:aws:|callback|cloudfront|secrets?/i.test(line) || file.startsWith('infra/') ? 'external' : file.startsWith('apps/web/src/') || file === 'apps/web/index.html' || file.endsWith('AccountEmailSender.cs') ? 'visible' : 'internal';
    const hash = crypto.createHash('sha256').update(line.trim()).digest('hex');
    const exception = exceptions.find(e => e.path === file && e.hash === hash && e.reason && e.count >= matches.length);
    rows.push({path:file,line:index+1,category,confidence:'heuristic-review-required',occurrences:matches.length,hash,reason:exception?.reason ?? ''});
    if (!exception) failures.push(`${file}:${index+1} (${category})`);
  });
}
if (process.argv.includes('--check')) {
  if (failures.length) { console.error('Unreviewed legacy-brand references:\n'+failures.join('\n')); process.exitCode=1; }
  else console.log('Brand gate passed. All legacy references have exact-line exceptions.');
} else {
  fs.mkdirSync('output/phase7',{recursive:true});
  fs.writeFileSync('output/phase7/brand-inventory.json',JSON.stringify(rows,null,2)+'\n');
  /** Format a value as a quoted CSV field. */
  const quote = v => '"'+String(v).replaceAll('"','""')+'"';
  fs.writeFileSync('output/phase7/brand-inventory.csv', ['path,line,category,confidence,occurrences,hash,reason',...rows.map(r=>Object.values(r).map(quote).join(','))].join('\n')+'\n');
  console.log(`${rows.length} lines inventoried. Review classifications before renaming. Source text omitted.`);
}
