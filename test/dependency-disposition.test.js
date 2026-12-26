'use strict';

// Offline controls for unresolved-reference disposition (Kilo F-04).
//
// Every unresolved observation must carry a traceable disposition. A reference is
// never relabelled as external merely to make closure pass: a required reference
// that cannot be resolved keeps closure false.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '..');
const disp = require(path.join(ROOT, 'src/harness/dependency-disposition.js'));
const closure = require(path.join(ROOT, 'scripts/ci/dependency-closure.js'));

// The protected authorization key is an external operational prerequisite. It is
// never published, so whether a developer happens to hold one on disk must not
// change the canonical development dependency count. Pinning it as absent keeps
// the observation reported in every environment instead of letting a local key
// silently resolve it away.
const EXTERNAL_PREREQUISITES = Object.freeze(['evidence/qualification-authorization.key']);

function trace(arm) {
  return closure.traceClosure({
    root: ROOT,
    entries: closure.ENTRY_POINTS[arm],
    env: {},
    envAllowlist: [],
    statSync: (p) => {
      if (EXTERNAL_PREREQUISITES.includes(p)) throw new Error('ENOENT');
      return fs.statSync(path.join(ROOT, p));
    }
  });
}

test('disposition: every unresolved observation receives exactly one disposition', () => {
  for (const arm of ['session-b', 'session-a', 'cli']) {
    const t = trace(arm);
    const out = disp.disposeUnresolved({ unresolved: t.unresolved, root: ROOT });
    assert.equal(out.length, t.unresolved.length, arm);
    for (const d of out) {
      assert.ok(d.class, `${arm} ${d.target}`);
      assert.ok(d.from, `${arm} ${d.target}`);
      assert.ok(d.required === true || d.required === false, `${arm} ${d.target}`);
      assert.ok(typeof d.rationale === 'string' && d.rationale.length > 0, `${arm} ${d.target}`);
    }
  }
});

test('disposition: the reported totals are 43, 35 and 16 (94 unresolved)', () => {
  const counts = {};
  for (const arm of ['session-b', 'session-a', 'cli']) {
    counts[arm] = trace(arm).unresolved.length;
  }
  // session-b and session-a each carry one further observation than the audited
  // baseline: the protected authorization key, declared absent above so the count
  // cannot depend on a local key. The CLI arm grew from 12 to 16 because the CLI
  // gained the engineering-run entry point, which pulls in four further modules
  // with their own unresolved references.
  assert.deepEqual(counts, { 'session-b': 43, 'session-a': 35, cli: 16 });
  assert.equal(counts['session-b'] + counts['session-a'] + counts.cli, 94);
});

test('disposition: generated benchmark results cannot change the canonical count', () => {
  const baseline = {};
  for (const arm of ['session-b', 'session-a', 'cli']) {
    baseline[arm] = trace(arm).unresolved.length;
  }
  // A representative synthetic generated artifact, present and absent. The
  // canonical development verdict is computed over source and tooling, so
  // generated operational output must not move it either way.
  const synthetic = 'sandbox/results/session-b/benchmark-run-synthetic.json';
  const withGenerated = (arm) =>
    closure.traceClosure({
      root: ROOT,
      entries: closure.ENTRY_POINTS[arm],
      env: {},
      envAllowlist: [],
      statSync: (p) => {
        if (EXTERNAL_PREREQUISITES.includes(p)) throw new Error('ENOENT');
        if (p === synthetic) return { isFile: () => true };
        return fs.statSync(path.join(ROOT, p));
      },
      readFile: (p) => {
        if (p === synthetic) return Buffer.from('{"synthetic":true}');
        return fs.readFileSync(path.join(ROOT, p));
      }
    }).unresolved.length;
  for (const arm of ['session-b', 'session-a', 'cli']) {
    assert.equal(withGenerated(arm), baseline[arm], arm);
  }
});

test('disposition: an allowlisted-contract environment input is a runtime input, not a file', () => {
  const out = disp.disposeUnresolved({
    unresolved: [{ from: 'a.js', kind: 'env:external', target: '${SESSION_NAMES}', reason: 'ENV_NOT_ALLOWLISTED' }],
    root: ROOT
  });
  assert.equal(out[0].class, 'ENV_RUNTIME_INPUT');
  assert.equal(out[0].required, false);
});

test('disposition: a sensitive environment reference is refused, never read', () => {
  const out = disp.disposeUnresolved({
    unresolved: [{ from: 'a.js', kind: 'env:sensitive', target: 'process.env.API_KEY', reason: 'ENV_SENSITIVE' }],
    root: ROOT
  });
  assert.equal(out[0].class, 'ENV_SENSITIVE_REFUSED');
  assert.equal(out[0].required, false);
});

test('disposition: an existing directory root is resolved, not missing', () => {
  const out = disp.disposeUnresolved({
    unresolved: [{ from: 'a.js', kind: 'unresolved', target: 'sandbox/session-a/fixtures' }],
    root: ROOT
  });
  assert.equal(out[0].class, 'DIRECTORY_ROOT');
  assert.equal(out[0].required, true);
  assert.equal(out[0].resolved, true);
});

test('disposition: a declared runtime-generated path is contracted, not silently accepted', () => {
  const out = disp.disposeUnresolved({
    unresolved: [{ from: 'a.js', kind: 'unresolved', target: 'sandbox/results/session-a' }],
    root: ROOT
  });
  assert.ok(['DIRECTORY_ROOT', 'RUNTIME_GENERATED'].includes(out[0].class));
  assert.ok(out[0].rationale.length > 0);
});

test('disposition: a dynamic join is classified without claiming a resolved file', () => {
  const out = disp.disposeUnresolved({
    unresolved: [{ from: 'a.js', kind: 'path-join-dynamic', base: 'ROOT' }],
    root: ROOT
  });
  assert.equal(out[0].class, 'DYNAMIC_JOIN');
  assert.equal(out[0].required, false);
});

test('disposition: an absent required reference keeps closure false', () => {
  const out = disp.disposeUnresolved({
    unresolved: [{ from: 'a.js', kind: 'unresolved', target: 'sandbox/does-not-exist-xyz' }],
    root: ROOT
  });
  assert.equal(out[0].class, 'MISSING_REQUIRED');
  assert.equal(out[0].required, true);
  const summary = disp.summarize(out);
  assert.equal(summary.closureComplete, false);
  assert.equal(summary.missingRequired, 1);
});

test('disposition: closure stays false for the real trees while any required reference is missing', () => {
  for (const arm of ['session-b', 'session-a', 'cli']) {
    const out = disp.disposeUnresolved({ unresolved: trace(arm).unresolved, root: ROOT });
    const summary = disp.summarize(out);
    assert.equal(summary.closureComplete, summary.missingRequired === 0, arm);
  }
});

test('disposition: duplicate observations are deduplicated without losing edges', () => {
  const unresolved = [
    { from: 'a.js', kind: 'env:external', target: '${X}', reason: 'ENV_NOT_ALLOWLISTED' },
    { from: 'b.js', kind: 'env:external', target: '${X}', reason: 'ENV_NOT_ALLOWLISTED' },
    { from: 'a.js', kind: 'env:external', target: '${X}', reason: 'ENV_NOT_ALLOWLISTED' }
  ];
  const out = disp.disposeUnresolved({ unresolved, root: ROOT });
  const summary = disp.summarize(out);
  assert.equal(summary.observations, 3);
  assert.equal(summary.distinct, 2);
  assert.equal(summary.duplicates, 1);
});

test('disposition: output is deterministic across repeated evaluation', () => {
  const once = JSON.stringify(disp.disposeUnresolved({ unresolved: trace('cli').unresolved, root: ROOT }));
  const twice = JSON.stringify(disp.disposeUnresolved({ unresolved: trace('cli').unresolved, root: ROOT }));
  assert.equal(once, twice);
});

test('disposition: no disposition carries a credential value', () => {
  for (const arm of ['session-b', 'session-a', 'cli']) {
    const out = disp.disposeUnresolved({ unresolved: trace(arm).unresolved, root: ROOT });
    const text = JSON.stringify(out);
    assert.ok(!/-----BEGIN|gh[pousr]_[A-Za-z0-9]{20,}/.test(text), arm);
  }
});
