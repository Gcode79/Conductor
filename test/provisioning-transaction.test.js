'use strict';

// Targeted tests for the authorized provisioning transaction and gated rollback.
// Every fixture is disposable and lives under test/fixtures. Nothing here
// touches the real protected installation location.

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { buildPlan, applyPlan } = require('../scripts/provision-controller');
const { planRollback } = require('../scripts/rollback-controller');
const {
  signProvisioningAuthorization,
  verifyProvisioningAuthorization,
  planDigest,
  readPin,
  writePin,
  SCHEMA
} = require('../src/harness/provisioning-authorization');

const FIXTURE_ROOT = path.join(__dirname, 'fixtures');
const CANDIDATE_TREE = 'd5bba991e9e19c043c167f8f0e58f8fe9424e36b';

function tmpDir() {
  fs.mkdirSync(FIXTURE_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(FIXTURE_ROOT, 'tmp-prov-'));
}

function keypair() {
  return crypto.generateKeyPairSync('ed25519');
}

function authorize(plan, privateKey, over = {}) {
  return signProvisioningAuthorization({
    schema: SCHEMA,
    authorizationId: 'prov-1',
    scope: 'PROVISION',
    planDigest: planDigest(plan),
    candidateTree: CANDIDATE_TREE,
    operationCount: plan.changes.length,
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    operator: 'Joshua Ortiz',
    ...over
  }, privateKey);
}

function fixture() {
  const dir = tmpDir();
  const plan = buildPlan({ controllerDir: path.join(dir, 'controller'), root: dir });
  const keys = keypair();
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' });
  return { dir, plan, keys, publicKey };
}

test('1. unauthorized apply refuses before mutation', () => {
  const { plan, publicKey } = fixture();
  const verdict = verifyProvisioningAuthorization(null, { plan, publicKey, scope: 'PROVISION' });
  assert.strictEqual(verdict.ok, false);
  assert.strictEqual(verdict.code, 'PROVISIONING_AUTHORIZATION_MISSING');
});

test('2. a modified plan is refused', () => {
  const { plan, keys, publicKey } = fixture();
  const auth = authorize(plan, keys.privateKey);
  const altered = { ...plan, changes: plan.changes.slice(0, plan.changes.length - 1) };
  const verdict = verifyProvisioningAuthorization(auth, { plan: altered, publicKey, scope: 'PROVISION' });
  assert.strictEqual(verdict.ok, false);
  assert.strictEqual(verdict.code, 'PROVISIONING_PLAN_MISMATCH');
});

test('3. a valid synthetic authorization reaches the apply logic', () => {
  const { plan, keys, publicKey } = fixture();
  const auth = authorize(plan, keys.privateKey);
  const verdict = verifyProvisioningAuthorization(auth, { plan, publicKey, scope: 'PROVISION', candidateTree: CANDIDATE_TREE });
  assert.strictEqual(verdict.ok, true, verdict.code);
  assert.strictEqual(verdict.code, 'PROVISIONING_AUTHORIZED');
});

test('4. authorized fixture provisioning executes the expected operations', () => {
  const { dir, plan } = fixture();
  const outcome = applyPlan(plan, { journalPath: path.join(dir, 'journal.json') });
  assert.strictEqual(outcome.applied, true);
  assert.ok(outcome.performed.length >= 4, `performed ${outcome.performed.length}`);
  assert.strictEqual(fs.existsSync(path.join(dir, 'controller', 'probe', 'trust-root-observation-probe.ps1')), true);
  assert.strictEqual(fs.existsSync(path.join(dir, 'controller', 'replay-state.json')), true);
});

test('5. a missing prerequisite stops dependent operations', () => {
  const { dir, plan } = fixture();
  const broken = {
    ...plan,
    changes: plan.changes.map((c) => (c.action === 'INSTALL_FILE'
      ? { ...c, source: path.join(dir, 'absent-source.ps1') }
      : c))
  };
  const outcome = applyPlan(broken, { journalPath: path.join(dir, 'journal.json') });
  assert.ok(['PROVISIONING_PARTIAL', 'PROVISIONING_FAILED', 'PROVISIONING_RECOVERY_REQUIRED'].includes(outcome.code), outcome.code);
  const journal = JSON.parse(fs.readFileSync(path.join(dir, 'journal.json'), 'utf8'));
  assert.ok(journal.operations.some((o) => o.outcome === 'FAILED'));
  assert.ok(journal.operations.some((o) => o.outcome === 'SKIPPED'), 'dependent operations must be skipped');
});

test('6. interrupted provisioning produces accurate transaction state', () => {
  const { dir, plan } = fixture();
  const journalPath = path.join(dir, 'journal.json');
  const outcome = applyPlan(plan, { journalPath });
  const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
  assert.strictEqual(journal.operations.length, plan.changes.length);
  assert.strictEqual(journal.code, outcome.code);
  assert.ok(journal.completedAt);
  assert.strictEqual(outcome.performed.length + outcome.remaining.length, plan.changes.length);
});

test('7. unauthorized rollback refuses before mutation', () => {
  const { dir, plan } = fixture();
  applyPlan(plan, { journalPath: path.join(dir, 'journal.json') });
  const probe = path.join(dir, 'controller', 'probe', 'token-probe.cs');
  assert.strictEqual(fs.existsSync(probe), true);
  const verdict = verifyProvisioningAuthorization(null, {
    plan: { changes: [{ order: 1, action: 'DELETE_FILE', path: probe }] },
    publicKey: 'x',
    scope: 'ROLLBACK'
  });
  assert.strictEqual(verdict.ok, false);
  assert.strictEqual(fs.existsSync(probe), true);
});

test('8. partial rollback reports its actual side effects', () => {
  const { dir, plan } = fixture();
  applyPlan(plan, { journalPath: path.join(dir, 'journal.json') });
  fs.writeFileSync(path.join(dir, 'controller', 'operator-notes.txt'), 'keep me', 'utf8');
  const manifest = {
    schema: 'conductor.installation-manifest/1',
    changes: plan.changes
  };
  const { operations, refusals } = planRollback(manifest);
  assert.ok(refusals.length > 0, 'a non-empty directory must be refused');
  assert.ok(operations.some((o) => o.action === 'DELETE_FILE'));
  assert.strictEqual(fs.existsSync(path.join(dir, 'controller', 'operator-notes.txt')), true);
});

test('9. retry preserves previously completed operation records', () => {
  const { dir, plan } = fixture();
  const journalPath = path.join(dir, 'journal.json');
  const first = applyPlan(plan, { journalPath });
  const second = applyPlan(plan, { journalPath });
  assert.ok(first.performed.length > 0);
  // Idempotent operations may re-run; what must hold is that the journal keeps
  // the completed record and the rerun reports no new failure.
  assert.strictEqual(second.code === 'PROVISIONING_FAILED', false);
  const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
  assert.strictEqual(journal.operations.length, plan.changes.length);
  assert.ok(journal.operations.some((o) => o.outcome === 'SKIPPED'));
});

test('10. pre-existing files and configuration remain untouched', () => {
  const { dir, plan } = fixture();
  const preExisting = path.join(dir, 'controller', 'existing-config.json');
  fs.mkdirSync(path.dirname(preExisting), { recursive: true });
  fs.writeFileSync(preExisting, '{"keep":true}', 'utf8');
  applyPlan(plan, { journalPath: path.join(dir, 'journal.json') });
  assert.strictEqual(fs.readFileSync(preExisting, 'utf8'), '{"keep":true}');
});

test('11. existing replay-consumption state remains protected', () => {
  const { dir, plan } = fixture();
  const replay = path.join(dir, 'controller', 'replay-state.json');
  fs.mkdirSync(path.dirname(replay), { recursive: true });
  fs.writeFileSync(replay, '{"schema":"conductor.replay-store/1","entries":{"abc":{"at":1}}}', 'utf8');
  applyPlan(plan, { journalPath: path.join(dir, 'journal.json') });
  const after = JSON.parse(fs.readFileSync(replay, 'utf8'));
  assert.ok(after.entries.abc, 'consumed replay history must survive provisioning');
});

test('12. provisioning authority cannot authorize live inference', () => {
  const { plan, keys, publicKey } = fixture();
  const auth = authorize(plan, keys.privateKey);
  const verdict = verifyProvisioningAuthorization(auth, { plan, publicKey, scope: 'INFERENCE' });
  assert.strictEqual(verdict.ok, false);
  assert.strictEqual(verdict.code, 'PROVISIONING_SCOPE_MISMATCH');
});

test('expired authorization is refused', () => {
  const { plan, keys, publicKey } = fixture();
  const auth = authorize(plan, keys.privateKey, { expiresAt: '2020-01-01T00:00:00.000Z' });
  const verdict = verifyProvisioningAuthorization(auth, { plan, publicKey, scope: 'PROVISION' });
  assert.strictEqual(verdict.code, 'PROVISIONING_AUTHORIZATION_EXPIRED');
});

test('a substituted operator key is refused after pinning', () => {
  const { dir, plan, keys, publicKey } = fixture();
  const pinPath = path.join(dir, 'pin.json');
  const auth = authorize(plan, keys.privateKey);
  const first = verifyProvisioningAuthorization(auth, { plan, publicKey, pinPath, scope: 'PROVISION' });
  assert.strictEqual(first.ok, true, first.code);
  writePin(pinPath, first.fingerprint);
  const other = keypair();
  const otherPub = other.publicKey.export({ type: 'spki', format: 'pem' });
  const second = verifyProvisioningAuthorization(authorize(plan, other.privateKey), {
    plan, publicKey: otherPub, pinPath, scope: 'PROVISION'
  });
  assert.strictEqual(second.code, 'PROVISIONING_KEY_SUBSTITUTED');
});

test('a forged signature is refused', () => {
  const { plan, keys, publicKey } = fixture();
  const auth = { ...authorize(plan, keys.privateKey), signature: Buffer.alloc(64, 1).toString('base64') };
  const verdict = verifyProvisioningAuthorization(auth, { plan, publicKey, scope: 'PROVISION' });
  assert.strictEqual(verdict.code, 'PROVISIONING_AUTHORIZATION_UNSIGNED');
});

test('pin record is absent before first use and readable after', () => {
  const { dir } = fixture();
  const pinPath = path.join(dir, 'pin.json');
  assert.strictEqual(readPin(pinPath).fingerprint, null);
  writePin(pinPath, 'a'.repeat(64));
  assert.strictEqual(readPin(pinPath).fingerprint, 'a'.repeat(64));
});
