'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { replayOffline } = require('../../src/harness/anonymous-qualification');

function writeProof(dir, remainingMs) {
  if (fs.readdirSync(dir).length) throw new Error('NOT_EMPTY');
  const file = path.join(dir, 'proof.txt');
  const result = spawnSync(process.execPath, [
    '--permission', `--allow-fs-write=${file}`, '-e',
    "require('node:fs').writeFileSync('proof.txt','OK',{flag:'wx'})"
  ], { cwd: dir, env: {}, timeout: remainingMs, windowsHide: true });
  if (result.error || result.status !== 0) throw new Error('ISOLATED_WRITE_FAILED');
}

module.exports = (replies, limits) => replayOffline(replies, writeProof, limits);
