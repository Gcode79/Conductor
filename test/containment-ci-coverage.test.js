'use strict';

// C-090 guard: the CI-coverage / host-only claims in
// docs/PHASE3-CONTAINMENT-DESIGN.md section 6 must stay wired to reality.
// If a named file moves, a workflow stops running the contained suite, or
// the doc drops a host-only surface, this fails instead of letting the
// claim drift into a false CI guarantee.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const DESIGN_DOC = 'docs/PHASE3-CONTAINMENT-DESIGN.md';

const HOST_ONLY_SURFACES = [
  'test/adversarial-accountability.test.js',
  'test/powershell-accountability.integration.test.js',
  'scripts/iso/benchmark-sandbox-run.js',
  'scripts/iso/qualification-wsb.js',
  'src/harness/appcontainer-launcher.js',
  'test/dialect-proxy.test.js',
];

const CI_EXERCISED = [
  'test/containment-gate.test.js',
  'test/appcontainer-launcher.test.js',
  'test/qualification-wsb-mapping.test.js',
  'test/windows-compat.test.js',
  'test/phase3-governance.test.js',
  'test/adversarial-recovery.test.js',
];

describe('C-090 containment CI coverage claims', () => {
  it('design doc section 6 names every host-only surface and every CI-exercised suite', () => {
    const doc = read(DESIGN_DOC);
    assert.ok(doc.includes('## 6. CI coverage and the host-only list'), 'section 6 present');
    for (const rel of [...HOST_ONLY_SURFACES, ...CI_EXERCISED]) {
      assert.ok(doc.includes(rel), `design doc names ${rel}`);
    }
    assert.ok(doc.includes('never claimed by hosted CI'), 'non-claim stated explicitly');
  });

  it('every named surface exists on disk', () => {
    for (const rel of [...HOST_ONLY_SURFACES, ...CI_EXERCISED]) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `${rel} exists`);
    }
  });

  it('hosted regression runs the contained suite on both OS jobs', () => {
    const wf = read('.github/workflows/regression.yml');
    assert.ok(wf.includes('Run suite (ubuntu, contained)'), 'ubuntu contained step present');
    assert.ok(wf.includes('Run suite (windows, contained)'), 'windows contained step present');
    assert.match(wf, /run-contained\.js test/, 'contained runner invoked');
  });

  it('the contained suite structurally loads every *.test.js file', () => {
    const runner = read('scripts/run-tests.js');
    assert.match(runner, /readdirSync/, 'discovers test files from the directory');
    assert.match(runner, /\.test\.js/, 'filters to *.test.js');
    assert.match(runner, /require\(path\.join\(testDir/, 'requires each discovered file');
  });

  it('the operator-PC path is the documented self-hosted dispatch (conductor-win)', () => {
    const wf = read('.github/workflows/regression-selfhosted.yml');
    assert.ok(wf.includes('conductor-win'), 'self-hosted workflow targets the operator runner label');
    assert.match(wf, /run-contained\.js test/, 'self-hosted workflow runs the same contained suite');
  });

  it('host-only suites gate on their stated prereqs (skip, never crash, never silently pass)', () => {
    for (const rel of ['test/adversarial-accountability.test.js', 'test/powershell-accountability.integration.test.js']) {
      const src = read(rel);
      assert.ok(src.includes("process.platform === 'win32'"), `${rel} gates on win32`);
      assert.ok(src.includes('safeExists'), `${rel} probes prereqs denial-safely`);
      assert.match(src, /skip:\s*SKIP_REASON|skip:\s*PREREQS \? false/, `${rel} skips when prereqs absent`);
    }
  });
});
