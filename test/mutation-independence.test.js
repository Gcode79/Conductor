'use strict';

// C-081 acceptance-suite independence audit (Milestone 9): the suite must
// be shown to FAIL a deliberately weakened implementation — otherwise it
// might merely mirror the implementation's own tests.
//
// Method: copy the minimal tree phase3-governance.test.js needs (src/,
// scripts/, anchors, two evidence dirs, package.json) into a scratch dir
// under the repo root, then:
//   control  — unmutated copy must PASS the verifier-binding assertions
//              (proves the copy is runnable and the assertions execute);
//   mutation — apply one weakening to the copy's src/core/verifier.js
//              (delete/disable exactly one fail-closed check) and require
//              the same assertions to FAIL.
// A mutation anchor that drifts from verifier.js fails this suite loudly
// (count !== 1), so the record cannot silently go stale. The real tree is
// never modified; scratch copies are removed after every run.

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const TARGET_TEST = 'phase3-governance.test.js';
const NAME_PATTERN = 'independent verifier binding|unanchored verifier registry is rejected';
const VERIFIER_REL = path.join('src', 'core', 'verifier.js');

const MUTATIONS = [
  {
    id: 'self-verification accepted (producer may verify own evidence)',
    anchor: [
      '  if (identitiesMatch(producerId, verifierId)) {',
      "    return { ok: false, code: 'SELF_VERIFICATION', reason: `verifier \"${verifierId}\" is the producer - not independent` };",
      '  }',
    ].join('\n'),
    replacement: '  // MUTATION C-081: producer-identity independence check removed',
  },
  {
    id: 'evidence hash mismatch accepted (tampered evidence verifies)',
    anchor: '  if (recomputed !== evidenceHash.toLowerCase()) {',
    replacement: '  if (false) { // MUTATION C-081: hash recomputation disabled',
  },
  {
    id: 'unanchored registry accepted (caller-invented trust)',
    anchor: '  if (registry.anchored !== true) {',
    replacement: '  if (false) { // MUTATION C-081: anchor requirement disabled',
  },
  {
    id: 'untrusted verifier accepted (registry membership unchecked)',
    anchor: "  if (!registry || typeof registry.isTrusted !== 'function' || !registry.isTrusted(verifierId)) {",
    replacement: '  if (false) { // MUTATION C-081: trusted-registry check disabled',
  },
  {
    id: 'empty step accepted (no artifacts still verifies)',
    anchor: [
      '  if (artifacts.length === 0) {',
      "    return { ok: false, code: 'MISSING_EVIDENCE', reason: 'completed step produced no artifacts to verify' };",
      '  }',
    ].join('\n'),
    replacement: '  // MUTATION C-081: empty-artifact rejection removed',
  },
];

let copySeq = 0;
const createdDirs = [];

function makeCopy() {
  copySeq += 1;
  const dir = path.join(ROOT, `.tmp-mutation-${process.pid}-${copySeq}`);
  createdDirs.push(dir);
  fs.mkdirSync(dir, { recursive: true });
  for (const rel of ['src', 'scripts']) {
    fs.cpSync(path.join(ROOT, rel), path.join(dir, rel), { recursive: true });
  }
  fs.cpSync(path.join(ROOT, 'fixtures', 'isolated', 'anchors'), path.join(dir, 'fixtures', 'isolated', 'anchors'), { recursive: true });
  for (const rel of ['accountability', 'qualification-ledger']) {
    fs.cpSync(path.join(ROOT, 'evidence', rel), path.join(dir, 'evidence', rel), { recursive: true });
  }
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(dir, 'package.json'));
  fs.mkdirSync(path.join(dir, 'test', 'fixtures'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'test', TARGET_TEST), path.join(dir, 'test', TARGET_TEST));
  return dir;
}

function runVerifierAssertions(dir) {
  // The child must not inherit this process's test-runner identity
  // (NODE_TEST_CONTEXT / NODE_TEST_WORKER_ID): a grandchild carrying them
  // trips the runner's recursion guard and silently skips every file.
  const env = { ...process.env, CONDUCTOR_TEST_MODE: '1' };
  for (const k of Object.keys(env)) if (k.startsWith('NODE_TEST')) delete env[k];
  const r = spawnSync(process.execPath, [
    '--test', `--test-name-pattern=${NAME_PATTERN}`, `test/${TARGET_TEST}`,
  ], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 16 * 1024 * 1024,
    env,
  });
  return { status: r.status, output: `${r.stdout || ''}\n${r.stderr || ''}` };
}

function countOf(text, needle) {
  return text.split(needle).length - 1;
}

function passCount(output) {
  const m = output.match(/pass (\d+)/);
  return m ? Number(m[1]) : -1;
}

function failCount(output) {
  const m = output.match(/fail (\d+)/);
  return m ? Number(m[1]) : -1;
}

after(() => {
  for (const dir of createdDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe('C-081 acceptance independence (mutation record)', () => {
  it('control: unmutated verifier copy passes the binding assertions', () => {
    const dir = makeCopy();
    try {
      const { status, output } = runVerifierAssertions(dir);
      assert.equal(status, 0, `control run must pass:\n${output.slice(-3000)}`);
      assert.ok(passCount(output) >= 5, `control must actually execute assertions (pass=${passCount(output)}):\n${output.slice(-2000)}`);
      assert.equal(failCount(output), 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  for (const mutation of MUTATIONS) {
    it(`mutation caught: ${mutation.id}`, () => {
      const dir = makeCopy();
      try {
        const verifierPath = path.join(dir, VERIFIER_REL);
        const original = fs.readFileSync(verifierPath, 'utf8');
        assert.equal(countOf(original, mutation.anchor), 1, `mutation anchor for "${mutation.id}" must occur exactly once in verifier.js (drift detected)`);
        fs.writeFileSync(verifierPath, original.replace(mutation.anchor, mutation.replacement));

        const { status, output } = runVerifierAssertions(dir);
        assert.notEqual(status, 0, `weakened verifier must FAIL the suite:\n${output.slice(-3000)}`);
        assert.ok(failCount(output) >= 1, `failure must be test assertion failures, not a load crash:\n${output.slice(-2000)}`);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  }

  it('the real verifier.js is untouched by the harness', () => {
    const real = fs.readFileSync(path.join(ROOT, VERIFIER_REL), 'utf8');
    for (const mutation of MUTATIONS) {
      assert.equal(countOf(real, mutation.anchor), 1, `real verifier still contains the check: ${mutation.id}`);
      assert.ok(!real.includes('MUTATION C-081'), 'no mutation marker leaked into the real tree');
    }
  });
});
