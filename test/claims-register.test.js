'use strict';

// C-100 / C-091 guards: public claims must stay traced to evidence
// (docs/CLAIMS-EVIDENCE-REGISTER.md) and the secret-scanning capability
// record must stay wired to the infra doc. If README wording drifts back
// to universality absolutes, the savings anti-claim is dropped, the
// dependency surface grows, or the capability record vanishes, this fails.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('C-100 claims-to-evidence register', () => {
  it('register exists, inventories README.md, and uses SUPPORTED/QUALIFIED dispositions', () => {
    const register = read('docs/CLAIMS-EVIDENCE-REGISTER.md');
    assert.ok(register.includes('README.md'), 'register inventories the README surface');
    assert.ok(register.includes('SUPPORTED'), 'register records supported claims');
    assert.ok(register.includes('QUALIFIED'), 'register records qualified claims honestly');
  });

  it('README carries no universality absolutes', () => {
    const readme = read('README.md');
    assert.ok(!readme.includes('any agent, any model'), 'removed universality claim must not return');
    assert.ok(!/universal compatibility/i.test(readme), 'no universal-compatibility claim');
    assert.ok(!/production.ready/i.test(readme), 'no production-readiness claim');
  });

  it('README retains the anti-claims verbatim in substance', () => {
    const readme = read('README.md');
    assert.ok(readme.includes('not\nevidence of real-model-token savings') || readme.includes('not evidence of real-model-token savings'),
      'simulated-benchmark disclaimer retained');
    assert.ok(readme.includes('no real-agent performance claim is made'), 'limitations anti-claim retained');
    assert.ok(readme.includes('is **not** OS security against real agents'), 'security-scope limitation retained');
  });

  it('zero-dependency claim stays true (package.json)', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.deepEqual(Object.keys(pkg.dependencies || {}), [], 'no runtime dependencies');
    assert.deepEqual(Object.keys(pkg.devDependencies || {}), [], 'no dev dependencies');
  });
});

describe('C-091 secret-scanning capability record', () => {
  it('infra doc records the secret-scanning capability trail with probe evidence', () => {
    const doc = read('docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md');
    assert.ok(doc.includes('PLAN_RESTRICTED'), 'capability verdict recorded');
    assert.ok(doc.includes('Resource not accessible by integration'), 'probe evidence cited');
    assert.ok(doc.includes('security.yml'), 'local defence-in-depth scan named');
  });

  it('security workflow header agrees with the recorded verdict', () => {
    const wf = read('.github/workflows/security.yml');
    assert.ok(wf.includes('default-enabled for public repositories'), 'workflow header records public-repo defaults');
    assert.ok(!wf.includes('PLAN_RESTRICTED'), 'stale private-plan verdict removed');
    assert.ok(!wf.includes('recorded as UNVERIFIED'), 'stale UNVERIFIED verdict removed');
  });
});
