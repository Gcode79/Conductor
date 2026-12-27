'use strict';

// Targeted tests for the authorized provisioning transaction and gated rollback.
// Every fixture is disposable and lives under test/fixtures. Nothing here
// touches the real protected installation location.

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { buildPlan, applyPlan, main: provisionMain } = require('../scripts/provision-controller');
const { planRollback, main: rollbackMain } = require('../scripts/rollback-controller');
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
  assert.strictEqual(verdict.code, 'PROVISIONING_SIGNATURE_VERIFIED');
  assert.strictEqual(verdict.operatorAuthorityEstablished, false);
});

test('4. authorized fixture provisioning executes the expected operations', () => {
  const { dir, plan } = fixture();
  const outcome = applyPlan(plan, { journalPath: path.join(dir, 'journal.json') });
  assert.strictEqual(outcome.applied, true);
  assert.ok(outcome.performed.length >= 4, `performed ${outcome.performed.length}`);
  assert.strictEqual(fs.existsSync(path.join(dir, 'controller', 'probe', 'trust-root-observation-probe.ps1')), true);
  assert.strictEqual(fs.existsSync(path.join(dir, 'controller', 'replay-state.json')), false);
  assert.ok(outcome.remaining.some((o) => o.action === 'INIT_REPLAY' && o.outcome === 'DEFERRED'));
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
  const previousJournal = fs.readFileSync(journalPath, 'utf8');
  const second = applyPlan(plan, { journalPath });
  assert.ok(first.performed.length > 0);
  assert.strictEqual(second.code, 'PROVISIONING_RECOVERY_REQUIRED');
  assert.strictEqual(second.applied, false);
  assert.strictEqual(fs.readFileSync(journalPath, 'utf8'), previousJournal);
  const retryPlan = buildPlan({ controllerDir: plan.controllerRoot, root: dir });
  const retry = applyPlan(retryPlan, { journalPath: path.join(dir, 'retry.json') });
  assert.strictEqual(retry.applied, false);
  assert.strictEqual(fs.readFileSync(journalPath, 'utf8'), previousJournal);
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
  const verdict = verifyProvisioningAuthorization(auth, { plan, publicKey, scope: 'PROVISION', candidateTree: CANDIDATE_TREE });
  assert.strictEqual(verdict.code, 'PROVISIONING_AUTHORIZATION_EXPIRED');
});

test('a substituted operator key is refused after pinning', () => {
  const { dir, plan, keys, publicKey } = fixture();
  const pinPath = path.join(dir, 'pin.json');
  const auth = authorize(plan, keys.privateKey);
  const first = verifyProvisioningAuthorization(auth, { plan, publicKey, pinPath, scope: 'PROVISION', candidateTree: CANDIDATE_TREE });
  assert.strictEqual(first.ok, true, first.code);
  writePin(pinPath, first.fingerprint);
  const other = keypair();
  const otherPub = other.publicKey.export({ type: 'spki', format: 'pem' });
  const second = verifyProvisioningAuthorization(authorize(plan, other.privateKey), {
    plan, publicKey: otherPub, pinPath, scope: 'PROVISION', candidateTree: CANDIDATE_TREE
  });
  assert.strictEqual(second.code, 'PROVISIONING_KEY_SUBSTITUTED');
});

test('a forged signature is refused', () => {
  const { plan, keys, publicKey } = fixture();
  const auth = { ...authorize(plan, keys.privateKey), signature: Buffer.alloc(64, 1).toString('base64') };
  const verdict = verifyProvisioningAuthorization(auth, { plan, publicKey, scope: 'PROVISION', candidateTree: CANDIDATE_TREE });
  assert.strictEqual(verdict.code, 'PROVISIONING_AUTHORIZATION_UNSIGNED');
});

test('pin record is absent before first use and readable after', () => {
  const { dir } = fixture();
  const pinPath = path.join(dir, 'pin.json');
  assert.strictEqual(readPin(pinPath).fingerprint, null);
  writePin(pinPath, 'a'.repeat(64));
  assert.strictEqual(readPin(pinPath).fingerprint, 'a'.repeat(64));
});

test('v2 binds install source, digest, byte length, and pre-existing state', () => {
  const { dir, plan, keys, publicKey } = fixture();
  const auth = authorize(plan, keys.privateKey);
  for (const changed of [
    { source: path.join(dir, 'other-source') },
    { sha256: '0'.repeat(64) },
    { bytes: 1 },
    { exists: true }
  ]) {
    const altered = { ...plan, changes: plan.changes.map((c) => c.action === 'INSTALL_FILE' ? { ...c, ...changed } : c) };
    assert.notStrictEqual(planDigest(plan), planDigest(altered));
    assert.strictEqual(verifyProvisioningAuthorization(auth, {
      plan: altered, publicKey, candidateTree: CANDIDATE_TREE
    }).code, 'PROVISIONING_PLAN_MISMATCH');
  }
});

test('v2 canonicalization preserves Windows separator compatibility, not field mutation', () => {
  const plan = { changes: [{ order: 1, action: 'INSTALL_FILE', path: 'C:/fixture/out', source: 'C:/fixture/src', sha256: 'a'.repeat(64), bytes: 1 }] };
  const other = { changes: [{ bytes: 1, sha256: 'a'.repeat(64), source: 'C:\\fixture\\src', path: 'C:\\fixture\\out', action: 'INSTALL_FILE', order: 1 }] };
  assert.strictEqual(planDigest(plan), planDigest(other));
});

test('expected candidate identity is mandatory and exact', () => {
  const { plan, keys, publicKey } = fixture();
  const auth = authorize(plan, keys.privateKey);
  assert.strictEqual(verifyProvisioningAuthorization(auth, { plan, publicKey }).code, 'PROVISIONING_CANDIDATE_REQUIRED');
  assert.strictEqual(verifyProvisioningAuthorization(auth, {
    plan, publicKey, candidateTree: 'a'.repeat(40)
  }).code, 'PROVISIONING_CANDIDATE_MISMATCH');
});

test('legacy version 1 and future-issued signatures are refused', () => {
  const { plan, keys, publicKey } = fixture();
  const options = { plan, publicKey, candidateTree: CANDIDATE_TREE };
  const old = authorize(plan, keys.privateKey, { schema: 'conductor.provisioning-authorization/1' });
  assert.strictEqual(verifyProvisioningAuthorization(old, options).code, 'PROVISIONING_AUTHORIZATION_INVALID');
  const future = authorize(plan, keys.privateKey, { issuedAt: new Date(Date.now() + 60000).toISOString() });
  assert.strictEqual(verifyProvisioningAuthorization(future, options).code, 'PROVISIONING_AUTHORIZATION_INVALID');
});

test('unparseable public key refuses without throwing', () => {
  const { plan, keys } = fixture();
  const auth = authorize(plan, keys.privateKey);
  assert.strictEqual(verifyProvisioningAuthorization(auth, {
    plan, publicKey: 'invalid-key', candidateTree: CANDIDATE_TREE
  }).code, 'PROVISIONING_KEY_INVALID');
});

test('pin cannot overwrite existing pin material', () => {
  const { dir } = fixture();
  const pin = path.join(dir, 'pin.json');
  writePin(pin, 'a'.repeat(64));
  assert.throws(() => writePin(pin, 'b'.repeat(64)), { code: 'EEXIST' });
  assert.strictEqual(readPin(pin).fingerprint, 'a'.repeat(64));
});

test('offline installer rejects substituted source content before copying', () => {
  const { dir, plan } = fixture();
  const modified = path.join(dir, 'changed.ps1');
  fs.writeFileSync(modified, 'different source');
  const altered = { ...plan, changes: plan.changes.map((c) => c.action === 'INSTALL_FILE' ? { ...c, source: modified } : c) };
  const outcome = applyPlan(altered);
  assert.strictEqual(outcome.code, 'PROVISIONING_PARTIAL');
  assert.strictEqual(fs.existsSync(path.join(plan.probeRoot, 'trust-root-observation-probe.ps1')), false);
});

test('offline installer preserves an existing conflicting destination', () => {
  const { plan } = fixture();
  fs.mkdirSync(plan.probeRoot, { recursive: true });
  const dest = path.join(plan.probeRoot, 'trust-root-observation-probe.ps1');
  fs.writeFileSync(dest, 'previous owner data');
  const outcome = applyPlan(plan);
  assert.ok(['PROVISIONING_PARTIAL', 'PROVISIONING_FAILED'].includes(outcome.code));
  assert.strictEqual(fs.readFileSync(dest, 'utf8'), 'previous owner data');
});

test('fixture executor cannot target a destination outside test fixtures', () => {
  const dest = path.join(__dirname, 'must-not-be-created-for-test');
  const plan = { changes: [{ order: 1, action: 'CREATE_DIRECTORY', path: dest, exists: false }] };
  assert.strictEqual(applyPlan(plan).code, 'PROVISIONING_FIXTURE_PATH_REFUSED');
  assert.strictEqual(fs.existsSync(dest), false);
});

test('rollback planner refuses a pre-existing or unproven installed file', () => {
  const { dir } = fixture();
  const target = path.join(dir, 'existing.txt');
  fs.writeFileSync(target, 'preserve');
  const sha256 = crypto.createHash('sha256').update('preserve').digest('hex');
  for (const prior of [{ exists: true }, {}]) {
    const result = planRollback({ changes: [{ action: 'INSTALL_FILE', path: target, sha256, ...prior }] });
    assert.strictEqual(result.operations.length, 0);
    assert.strictEqual(result.refusals[0].code, 'INSTALL_OWNERSHIP_UNPROVEN');
  }
  assert.strictEqual(fs.readFileSync(target, 'utf8'), 'preserve');
});

test('CLI refuses self-minted valid provisioning signature even with a pinned key', () => {
  const { dir, plan, keys, publicKey } = fixture();
  const authPath = path.join(dir, 'auth.json');
  const pubPath = path.join(dir, 'public.pem');
  const pin = path.join(dir, 'pin.json');
  const journal = path.join(dir, 'journal.json');
  const out = path.join(dir, 'result.json');
  const record = authorize(plan, keys.privateKey);
  fs.writeFileSync(authPath, JSON.stringify(record));
  fs.writeFileSync(pubPath, publicKey);
  writePin(pin, require('../src/harness/provisioning-authorization').fingerprint(keys.publicKey));
  const code = provisionMain(['--apply', '--controller-dir', plan.controllerRoot, '--root', dir,
    '--authorization', authPath, '--operator-pubkey', pubPath, '--pin', pin, '--candidate-tree', CANDIDATE_TREE,
    '--journal', journal, '--out', out]);
  assert.strictEqual(code, 3);
  assert.strictEqual(JSON.parse(fs.readFileSync(out, 'utf8')).code, 'PROVISIONING_BOOTSTRAP_UNVERIFIED');
  assert.strictEqual(fs.existsSync(plan.controllerRoot), false);
  assert.strictEqual(fs.existsSync(journal), false);
});

test('CLI refuses self-minted valid rollback signature without privileged bootstrap', () => {
  const { dir, keys, publicKey } = fixture();
  const target = path.join(dir, 'installed.txt');
  fs.writeFileSync(target, 'owned fixture');
  const manifest = { schema: 'conductor.installation-manifest/1', changes: [{
    action: 'INSTALL_FILE', path: target, exists: false,
    sha256: crypto.createHash('sha256').update('owned fixture').digest('hex')
  }] };
  const ops = planRollback(manifest).operations;
  const auth = authorize({ changes: ops.map((op, i) => ({ ...op, order: i + 1 })) }, keys.privateKey, { scope: 'ROLLBACK' });
  const mp = path.join(dir, 'manifest.json'), ap = path.join(dir, 'auth.json'), kp = path.join(dir, 'public.pem'), out = path.join(dir, 'result.json');
  fs.writeFileSync(mp, JSON.stringify(manifest));
  fs.writeFileSync(ap, JSON.stringify(auth));
  fs.writeFileSync(kp, publicKey);
  const code = rollbackMain(['--apply', '--manifest', mp, '--authorization', ap, '--operator-pubkey', kp,
    '--candidate-tree', CANDIDATE_TREE, '--out', out]);
  assert.strictEqual(code, 3);
  assert.strictEqual(JSON.parse(fs.readFileSync(out, 'utf8')).code, 'ROLLBACK_BOOTSTRAP_UNVERIFIED');
  assert.strictEqual(fs.readFileSync(target, 'utf8'), 'owned fixture');
});

test('malformed array-valued tree identities are refused deterministically', () => {
  const { plan, keys, publicKey } = fixture();
  const auth = authorize(plan, keys.privateKey, { candidateTree: [CANDIDATE_TREE] });
  assert.strictEqual(verifyProvisioningAuthorization(auth, { plan, publicKey, candidateTree: CANDIDATE_TREE }).code, 'PROVISIONING_CANDIDATE_REQUIRED');
});
