'use strict';

// Harmless canary for the Job Object runner. Writes its verdict to a file so the
// result survives a detached console. Attempts one grandchild spawn only.

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const mode = process.argv[2] || 'spawn';
const out = process.argv[3];

function emit(obj) {
  const text = JSON.stringify(obj);
  if (out) fs.writeFileSync(out, text);
  try { process.stdout.write(text); } catch (e) { /* detached console */ }
}

if (mode === 'spawn') {
  const r = spawnSync(process.execPath, ['-e', 'process.exit(0)'], { encoding: 'utf8', timeout: 10000 });
  const blocked = r.error ? String(r.error.code || r.error.message) : null;
  emit({ canary: 'grandchild-spawn', blocked: !!blocked, error: blocked, status: r.status });
  process.exit(0);
}

if (mode === 'mem') {
  const chunks = [];
  try {
    for (let i = 0; i < 64; i += 1) chunks.push(Buffer.alloc(64 * 1024 * 1024, 1));
    emit({ canary: 'memory', allocatedMB: chunks.length * 64, blocked: false });
  } catch (e) {
    emit({ canary: 'memory', allocatedMB: chunks.length * 64, blocked: true, error: String(e.message).slice(0, 120) });
  }
  process.exit(0);
}

emit({ canary: 'unknown-mode', mode });
process.exit(1);
