'use strict';

// Read-only verification of the proposed ECC skills diff. Applies the insertion
// in memory, validates the result, and reports. Writes nothing.

const fs = require('node:fs');
const path = require('node:path');

const PROD = path.join(process.env.USERPROFILE, '.kilo', 'kilo.jsonc');
const DIFF = path.join(__dirname, '..', '..', 'rollbacks', 'kilo-ecc-skills-20261223', 'proposed.diff');

const original = fs.readFileSync(PROD, 'utf8');
const diff = fs.readFileSync(DIFF, 'utf8');

// The diff adds one block after the subagent_model line. Line endings are CRLF
// in production, so the anchor and insertion must match exactly.
const eol = original.includes('\r\n') ? '\r\n' : '\n';
const anchor = `  "subagent_model": "omniroute/gemini/gemini-3.1-flash-lite",${eol}`;
const insertion = `  "skills": {${eol}    "paths": ["C:\\\\Users\\\\josho\\\\ECC\\\\skills"]${eol}  },${eol}`;
if (!original.includes(anchor)) { console.log('FAIL: anchor line not found in production config'); process.exitCode = 1; }
if (!diff.includes('"skills"')) { console.log('FAIL: diff does not add skills'); process.exitCode = 1; }

const patched = original.replace(anchor, anchor + insertion);
const before = JSON.parse(original);
const after = JSON.parse(patched);

const added = Object.keys(after).filter((k) => !(k in before));
const removed = Object.keys(before).filter((k) => !(k in after));
const changed = Object.keys(before).filter((k) => k in after && JSON.stringify(before[k]) !== JSON.stringify(after[k]));

console.log(JSON.stringify({
  diffApplies: patched !== original,
  patchedIsValidJson: true,
  addedKeys: added,
  removedKeys: removed,
  changedKeys: changed,
  skills: after.skills,
  keyCountBefore: Object.keys(before).length,
  keyCountAfter: Object.keys(after).length,
  productionUntouched: fs.readFileSync(PROD, 'utf8') === original
}, null, 2));
