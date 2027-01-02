'use strict';
// Adversarial recovery regression tests.
// Covers the two defects found by the independent recovery audit:
//   1. financial containment: expired / future-dated / fabricated / unverified
//      eligibility records must be rejected BEFORE dispatch, and production must
//      accept only explicitly trusted provenance sources;
//   2. accountability: the completion gate must independently validate entry
//      CONTENT, not merely the presence of a classification or a field.
// All eligibility evaluation uses a deterministic clock and isolated fixtures.
// No inference is dispatched and no production file is written.
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const GATE_SCRIPT = path.join(ROOT, 'scripts/accountability/completion-gate.ps1');
const ISOLATED_FIXTURE_ROOT = path.join(ROOT, 'test/fixtures/isolated');

const { evaluateRouteEligibility, TRUSTED_PROVENANCE_SOURCES } = require(path.join(ROOT, 'src/harness/route-eligibility'));

const NOW = Date.parse('2026-12-23T00:30:00.000Z');
const FRESH = '2026-12-23T00:00:00.000Z';

function route(over = {}) {
  return {
    model: 'openrouter/nvidia/nemotron-3.5-super-vl:free',
    classification: 'PREVENTIVE_REMOTE',
    providerSidePreventiveControl: 'account-zero-spend-lock',
    noPaidFallback: true,
    quotaState: 'healthy',
    provenance: { source: 'omniroute-audit', verifiedAt: FRESH, maxAgeMs: 3600000 },
    ...over
  };
}

function evaluate(record, extra = {}) {
  return evaluateRouteEligibility({ model: record.model, registry: [record], nowMs: NOW, ...extra });
}

describe('Financial containment: eligibility rejection before dispatch', () => {
  it('accepts a fresh, trusted, provider-controlled route (control case)', () => {
    const r = evaluate(route());
    assert.equal(r.eligible, true, r.reason);
    assert.equal(r.classification, 'PREVENTIVE_REMOTE');
  });

  it('rejects an expired provenance record', () => {
    const r = evaluate(route({ provenance: { source: 'omniroute-audit', verifiedAt: '2026-12-20T00:00:00.000Z', maxAgeMs: 3600000 } }));
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'EXPIRED');
  });

  it('rejects a future-dated provenance record', () => {
    const r = evaluate(route({ provenance: { source: 'omniroute-audit', verifiedAt: '2026-12-23T20:12:00.000Z', maxAgeMs: 3600000 } }));
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'FUTURE_DATED');
  });

  it('rejects a fabricated provenance source in production', () => {
    const r = evaluate(route({ provenance: { source: 'test-synthetic-fixture', verifiedAt: FRESH, maxAgeMs: 3600000 } }));
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'UNTRUSTED_SOURCE');
  });

  it('rejects a provenance record with no source at all', () => {
    const r = evaluate(route({ provenance: { verifiedAt: FRESH, maxAgeMs: 3600000 } }));
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'UNVERIFIED');
  });

  it('rejects a model with no eligibility record', () => {
    const r = evaluateRouteEligibility({ model: 'openrouter/unknown/model', registry: [], nowMs: NOW });
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'UNVERIFIED');
  });

  it('rejects duplicate conflicting eligibility records', () => {
    const r = evaluateRouteEligibility({ model: route().model, registry: [route(), route({ classification: 'BILLABLE' })], nowMs: NOW });
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'UNVERIFIED');
  });

  it('rejects a billable route', () => {
    const r = evaluate(route({ classification: 'BILLABLE', costClass: 'billable' }));
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'BILLABLE');
  });

  it('rejects a route that permits paid fallback', () => {
    const r = evaluate(route({ noPaidFallback: false }));
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'FALLBACK_FORBIDDEN');
  });

  it('rejects an exhausted quota that would trigger paid fallback', () => {
    const r = evaluate(route({ quotaState: 'exhausted' }));
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'QUOTA_EXHAUSTED');
  });

  it('rejects a free-label-only route with no provider-side control', () => {
    const r = evaluate(route({ classification: 'FREE_LABEL_ONLY', providerSidePreventiveControl: null }));
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'FREE_LABEL_ONLY');
  });

  it('rejects a remote route whose provider-side control is not recognised', () => {
    const r = evaluate(route({ providerSidePreventiveControl: 'trust-me' }));
    assert.equal(r.eligible, false);
    assert.equal(r.classification, 'UNVERIFIED');
  });

  it('production registry contains no synthetic route and only trusted sources', () => {
    const { routes } = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/conductor-route-registry.json'), 'utf8'));
    assert.ok(routes.length > 0);
    for (const r of routes) {
      assert.notEqual(r.provenance && r.provenance.source, 'test-synthetic-fixture', `${r.model} carries a synthetic source`);
      assert.ok(TRUSTED_PROVENANCE_SOURCES.includes(r.provenance.source), `${r.model} source ${r.provenance.source} is not trusted`);
    }
    assert.equal(routes.some((r) => r.classification === 'PREVENTIVE_REMOTE'), false, 'no synthetic remote route may remain');
  });

  it('production registry keeps its original eligibility timestamp', () => {
    const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/conductor-route-registry.json'), 'utf8'));
    assert.equal(reg.generatedAt, '2026-12-22T20:15:00-10:00');
  });

  it('zero-cost allowlist timestamp is restored to the verified pre-change baseline', () => {
    const allow = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/zero-cost-models.json'), 'utf8'));
    assert.equal(allow.generatedAt, '2026-12-22T03:31:33.7864500-10:00');
    assert.ok(Date.parse(allow.generatedAt) <= NOW, 'allowlist timestamp must not be future-dated');
  });
});

describe('Accountability: completion gate validates content, not fields', {
  skip: process.platform !== 'win32' ? 'requires Windows PowerShell completion gate' : false
}, () => {
  let dir;
  let ledger;
  let criteria;

  function runGate(args) {
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', GATE_SCRIPT, ...args], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    return { exitCode: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
  }

  function writeLedger(text) { fs.writeFileSync(ledger, text); }

  const COMPLIANT = `# Evidence Ledger\n\n### [20261223-120000] Compliant claim\n- Classification: VERIFIED\n- Traceability: node scripts/run-tests.js -> 260 pass 0 fail (exit 0)\n- Timestamp: 2026-12-23T12:00:00Z\n- Verified by: Reviewer:v1:1\n`;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(ISOLATED_FIXTURE_ROOT, 'kilo-recovery-test-'));
    ledger = path.join(dir, 'ledger.md');
    criteria = path.join(dir, 'criteria.md');
    fs.writeFileSync(criteria, '# Criteria\n- [x] ac-001 artifact produced\n- Classification: VERIFIED\n');
  });

  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('allows a fully compliant ledger with verified criteria (control case)', () => {
    writeLedger(COMPLIANT);
    const r = runGate(['-LedgerPath', ledger, '-AcceptanceCriteriaPath', criteria]);
    assert.equal(r.exitCode, 0, r.stdout);
    assert.match(r.stdout, /COMPLETION ALLOWED/);
  });

  it('rejects a malformed entry missing Timestamp and Verified by', () => {
    writeLedger(`# L\n\n### [x] Partial\n- Classification: VERIFIED\n- Traceability: node scripts/run-tests.js -> ok\n`);
    const r = runGate(['-LedgerPath', ledger, '-AcceptanceCriteriaPath', criteria]);
    assert.equal(r.exitCode, 1, r.stdout);
    assert.match(r.stdout, /MALFORMED/);
  });

  it('rejects an invalid artifact hash', () => {
    writeLedger(`# L\n\n### [x] Bad hash\n- Classification: VERIFIED\n- Traceability: artifact sha256:abc123 (truncated)\n- Timestamp: 2026-12-23T12:00:00Z\n- Verified by: Reviewer:v1:1\n`);
    const r = runGate(['-LedgerPath', ledger, '-AcceptanceCriteriaPath', criteria]);
    assert.equal(r.exitCode, 1, r.stdout);
    assert.match(r.stdout, /INVALID_ARTIFACT_HASH/);
  });

  it('rejects self-verification', () => {
    writeLedger(`# L\n\n### [x] Self\n- Classification: VERIFIED\n- Traceability: node scripts/run-tests.js -> ok\n- Timestamp: 2026-12-23T12:00:00Z\n- Verified by: self\n`);
    const r = runGate(['-LedgerPath', ledger, '-AcceptanceCriteriaPath', criteria]);
    assert.equal(r.exitCode, 1, r.stdout);
    assert.match(r.stdout, /SELF_VERIFICATION/);
  });

  it('rejects a verifier outside the trusted set', () => {
    writeLedger(COMPLIANT);
    const r = runGate(['-LedgerPath', ledger, '-AcceptanceCriteriaPath', criteria, '-TrustedVerifiers', 'Auditor:v9:1']);
    assert.equal(r.exitCode, 1, r.stdout);
    assert.match(r.stdout, /UNTRUSTED_VERIFIER/);
  });

  it('rejects an unsupported VERIFIED classification variant', () => {
    writeLedger(`# L\n\n### [x] Partial\n- Classification: VERIFIED (partial)\n- Traceability: node scripts/run-tests.js -> ok\n- Timestamp: 2026-12-23T12:00:00Z\n- Verified by: Reviewer:v1:1\n`);
    const r = runGate(['-LedgerPath', ledger, '-AcceptanceCriteriaPath', criteria]);
    assert.equal(r.exitCode, 1, r.stdout);
    assert.match(r.stdout, /UNSUPPORTED_CLASSIFICATION/);
  });

  it('rejects a placeholder traceability value', () => {
    writeLedger(`# L\n\n### [x] Placeholder\n- Classification: VERIFIED\n- Traceability: none\n- Timestamp: 2026-12-23T12:00:00Z\n- Verified by: Reviewer:v1:1\n`);
    const r = runGate(['-LedgerPath', ledger, '-AcceptanceCriteriaPath', criteria]);
    assert.equal(r.exitCode, 1, r.stdout);
    assert.match(r.stdout, /UNTRACEABLE/);
  });

  it('rejects a non-ISO-8601 timestamp', () => {
    writeLedger(`# L\n\n### [x] Bad time\n- Classification: VERIFIED\n- Traceability: node scripts/run-tests.js -> ok\n- Timestamp: yesterday\n- Verified by: Reviewer:v1:1\n`);
    const r = runGate(['-LedgerPath', ledger, '-AcceptanceCriteriaPath', criteria]);
    assert.equal(r.exitCode, 1, r.stdout);
    assert.match(r.stdout, /INVALID_TIMESTAMP/);
  });

  it('rejects completion when acceptance criteria are not supplied', () => {
    writeLedger(COMPLIANT);
    const r = runGate(['-LedgerPath', ledger]);
    assert.equal(r.exitCode, 1, r.stdout);
    assert.match(r.stdout, /MISSING_ACCEPTANCE_CRITERIA/);
  });

  it('rejects completion when acceptance criteria are unchecked', () => {
    writeLedger(COMPLIANT);
    fs.writeFileSync(criteria, '# Criteria\n- [ ] ac-001 artifact produced\n- Classification: VERIFIED\n');
    const r = runGate(['-LedgerPath', ledger, '-AcceptanceCriteriaPath', criteria]);
    assert.equal(r.exitCode, 1, r.stdout);
    assert.match(r.stdout, /UNCHECKED_CRITERIA/);
  });

  it('returns exit 2 when the acceptance criteria file is missing', () => {
    writeLedger(COMPLIANT);
    const r = runGate(['-LedgerPath', ledger, '-AcceptanceCriteriaPath', path.join(dir, 'nope.md')]);
    assert.equal(r.exitCode, 2, r.stdout);
    assert.match(r.stdout, /ACCEPTANCE CRITERIA NOT FOUND/);
  });
});
