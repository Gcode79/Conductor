'use strict';

// Applies the authorised ECC skills integration to kilo.jsonc.
// Refuses unless the change is exactly the single `skills` insertion, preserves
// CRLF line endings, writes a timestamped backup first, and re-validates.
// Dry-run by default: pass --apply to write.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PROD = path.join(process.env.USERPROFILE, '.kilo', 'kilo.jsonc');
const BACKUP_DIR = path.join(__dirname, '..', '..', 'rollbacks');
const SKILLS_PATH = 'C:\\Users\\josho\\ECC\\skills';
const apply = process.argv.includes('--apply');

const original = fs.readFileSync(PROD, 'utf8');
const eol = original.includes('\r\n') ? '\r\n' : '\n';
const anchor = `  "subagent_model": "omniroute/gemini/gemini-3.1-flash-lite",${eol}`;
const insertion = `  "skills": {${eol}    "paths": ["${SKILLS_PATH.replace(/\\/g, '\\\\')}"]${eol}  },${eol}`;

if (!original.includes(anchor)) { console.error('refusing: anchor line not found'); process.exitCode = 1; return; }
if (original.includes('"skills"')) { console.error('refusing: skills already present'); process.exitCode = 1; return; }

const patched = original.replace(anchor, anchor + insertion);
const before = JSON.parse(original);
const after = JSON.parse(patched);

const added = Object.keys(after).filter((k) => !(k in before));
const removed = Object.keys(before).filter((k) => !(k in after));
const changed = Object.keys(before).filter((k) => k in after && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
if (added.join() !== 'skills' || removed.length || changed.length) {
  console.error(`refusing: unexpected delta added=[${added}] removed=[${removed}] changed=[${changed}]`);
  process.exitCode = 1;
  return;
}

const report = {
  mode: apply ? 'apply' : 'dry-run',
  eol: eol === '\r\n' ? 'CRLF' : 'LF',
  added, removed, changed,
  skills: after.skills,
  sha256Before: crypto.createHash('sha256').update(original).digest('hex'),
  sha256After: crypto.createHash('sha256').update(patched).digest('hex')
};

if (apply) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(BACKUP_DIR, `kilo-ecc-skills-${stamp}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'kilo.jsonc.bak'), original);
  fs.writeFileSync(path.join(dir, 'sha256.txt'), `${report.sha256Before}  kilo.jsonc\n`);
  fs.writeFileSync(PROD, patched);
  report.backup = dir;
  report.written = fs.readFileSync(PROD, 'utf8') === patched;
}

console.log(JSON.stringify(report, null, 2));
