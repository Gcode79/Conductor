#!/usr/bin/env node
'use strict';

// Controller provisioning: plan first, apply only on explicit instruction.
//
// The default mode is a dry run. It computes the exact change inventory and
// writes it, touching nothing. `--apply` is required to mutate, and this
// assignment never invokes it.
//
// Every planned change is recorded in an installation manifest together with a
// pre-provisioning security snapshot, so rollback can restore the actual
// preceding state instead of guessing which permissions should exist.
//
// Exit codes:
//   0  plan produced (dry run) or applied
//   3  refused (preflight failed)
//   4  environment unavailable
//
// Usage:
//   node scripts/provision-controller.js [--dry-run|--apply] [--root <dir>]
//        [--controller-dir <dir>] [--out <plan.json>]

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { PROTECTED_CONTROLLER_ROOT, POLICY_SCHEMA } = require('../src/harness/controller-policy');

const MANIFEST_SCHEMA = 'conductor.installation-manifest/1';
const SNAPSHOT_SCHEMA = 'conductor.security-snapshot/1';
const {
  verifyProvisioningAuthorization,
  planDigest,
  writePin
} = require('../src/harness/provisioning-authorization');

function parseArgs(argv) {
  const out = { apply: false, controllerDir: PROTECTED_CONTROLLER_ROOT };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') out.apply = true;
    else if (arg === '--dry-run') out.apply = false;
    else if (arg === '--authorization') out.authorization = argv[++i];
    else if (arg === '--operator-pubkey') out.operatorPubkey = argv[++i];
    else if (arg === '--journal') out.journal = argv[++i];
    else if (arg === '--pin') out.pin = argv[++i];
    else if (arg === '--candidate-tree') out.candidateTree = argv[++i];
    else if (arg === '--root') out.root = argv[++i];
    else if (arg === '--controller-dir') out.controllerDir = argv[++i];
    else if (arg === '--out') out.out = argv[++i];
  }
  return out;
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function repoFile(rel) {
  return path.join(__dirname, '..', rel);
}

// Build the ordered change inventory. Pure: reads the filesystem, writes nothing.
function buildPlan({ controllerDir, root }) {
  const controllerRoot = controllerDir;
  const probeRoot = path.join(controllerRoot, 'probe');
  const keysRoot = path.join(root || path.dirname(controllerRoot), 'keys');
  const changes = [];
  const blockers = [];

  const dirs = [controllerRoot, probeRoot, keysRoot];
  for (const dir of dirs) {
    changes.push({
      action: 'CREATE_DIRECTORY',
      path: dir,
      exists: fs.existsSync(dir),
      idempotent: true
    });
  }

  const installs = [
    { source: repoFile('scripts/iso/trust-root-observation-probe.ps1'), target: path.join(probeRoot, 'trust-root-observation-probe.ps1') },
    { source: repoFile('scripts/iso/token-probe.cs'), target: path.join(probeRoot, 'token-probe.cs') }
  ];
  for (const item of installs) {
    if (!fs.existsSync(item.source)) {
      blockers.push({ code: 'SOURCE_MISSING', path: item.source });
      continue;
    }
    changes.push({
      action: 'INSTALL_FILE',
      source: item.source,
      path: item.target,
      sha256: sha256File(item.source),
      bytes: fs.statSync(item.source).size,
      exists: fs.existsSync(item.target),
      idempotent: true
    });
  }

  const policyPath = path.join(controllerRoot, 'controller-policy.json');
  changes.push({
    action: 'WRITE_POLICY',
    path: policyPath,
    schema: POLICY_SCHEMA,
    exists: fs.existsSync(policyPath),
    idempotent: false,
    note: 'operator-supplied; contains controller SID, probe digest, AppContainer SID and capabilities'
  });

  changes.push({
    action: 'INIT_REPLAY',
    path: path.join(controllerRoot, 'replay-state.json'),
    exists: fs.existsSync(path.join(controllerRoot, 'replay-state.json')),
    idempotent: true
  });

  changes.push({
    action: 'APPLY_ACL',
    path: controllerRoot,
    idempotent: true,
    note: 'controller identity owns the tree; agent identity denied write, delete, change-permission and take-ownership'
  });

  changes.forEach((change, index) => { change.order = index + 1; });

  return { changes, blockers, controllerRoot, probeRoot, keysRoot };
}
function captureSnapshot({ controllerRoot }) {
  const snapshot = { schema: SNAPSHOT_SCHEMA, capturedAt: new Date().toISOString(), root: controllerRoot, entries: [] };
  for (const rel of ['', 'probe']) {
    const dir = rel ? path.join(controllerRoot, rel) : controllerRoot;
    let exists = false;
    try {
      exists = fs.statSync(dir).isDirectory();
    } catch { exists = false; }
    snapshot.entries.push({ path: dir, kind: 'directory', exists, acl: null, note: 'ACL captured by elevated provisioning only' });
  }
  return snapshot;
}

function emit(payload, outPath) {
  const body = `${JSON.stringify(payload, null, 2)}\n`;
  if (outPath) fs.writeFileSync(outPath, body, 'utf8');
  else process.stdout.write(body);
}

// Dependency-ordered execution. Directories before files, files before policy,
// policy before replay state, ACL last because it depends on the tree existing.
// A failed step stops every dependent step; independent earlier work is kept and
// recorded so rollback has an accurate journal.
const DEPENDENCIES = {
  CREATE_DIRECTORY: [],
  INSTALL_FILE: ['CREATE_DIRECTORY'],
  WRITE_POLICY: ['CREATE_DIRECTORY'],
  INIT_REPLAY: ['CREATE_DIRECTORY', 'WRITE_POLICY'],
  APPLY_ACL: ['CREATE_DIRECTORY']
};

function applyPlan(plan, options = {}) {
  const journalPath = options.journalPath || null;
  const performed = [];
  const journal = {
    schema: 'conductor.provisioning-journal/1',
    startedAt: new Date().toISOString(),
    authorizationFingerprint: options.fingerprint || null,
    planDigest: planDigest(plan),
    operations: []
  };

  const writeJournal = () => {
    if (!journalPath) return;
    journal.updatedAt = new Date().toISOString();
    fs.writeFileSync(journalPath, `${JSON.stringify(journal, null, 2)}\n`, 'utf8');
  };
  writeJournal();

  const failedActions = new Set();
  let stopped = false;

  for (const change of plan.changes) {
    const deps = DEPENDENCIES[change.action] || [];
    const blockedBy = deps.filter((d) => failedActions.has(d));
    if (stopped || blockedBy.length > 0) {
      journal.operations.push({
        order: change.order,
        action: change.action,
        path: change.path,
        outcome: 'SKIPPED',
        detail: blockedBy.length > 0 ? `dependency failed: ${blockedBy.join(',')}` : 'earlier operation failed'
      });
      writeJournal();
      continue;
    }

    try {
      if (change.action === 'CREATE_DIRECTORY') {
        fs.mkdirSync(change.path, { recursive: true });
      } else if (change.action === 'INSTALL_FILE') {
        fs.mkdirSync(path.dirname(change.path), { recursive: true });
        fs.copyFileSync(change.source, change.path);
      } else if (change.action === 'WRITE_POLICY') {
        if (fs.existsSync(change.path)) {
          journal.operations.push({ order: change.order, action: change.action, path: change.path, outcome: 'SKIPPED', detail: 'policy already present; not overwritten' });
          writeJournal();
          continue;
        }
        journal.operations.push({ order: change.order, action: change.action, path: change.path, outcome: 'DEFERRED', detail: 'policy content is operator-supplied; write it before replay initialization' });
        writeJournal();
        continue;
      } else if (change.action === 'INIT_REPLAY') {
        if (fs.existsSync(change.path)) {
          journal.operations.push({ order: change.order, action: change.action, path: change.path, outcome: 'SKIPPED', detail: 'replay state exists; never reset' });
          writeJournal();
          continue;
        }
        fs.writeFileSync(change.path, `${JSON.stringify({ schema: 'conductor.replay-store/1', entries: {} })}\n`, 'utf8');
      } else if (change.action === 'APPLY_ACL') {
        journal.operations.push({ order: change.order, action: change.action, path: change.path, outcome: 'DEFERRED', detail: 'ACL application requires elevation and is not performed here' });
        writeJournal();
        continue;
      }
      performed.push({ order: change.order, action: change.action, path: change.path });
      journal.operations.push({ order: change.order, action: change.action, path: change.path, outcome: 'DONE' });
      writeJournal();
    } catch (err) {
      failedActions.add(change.action);
      stopped = true;
      journal.operations.push({
        order: change.order,
        action: change.action,
        path: change.path,
        outcome: 'FAILED',
        detail: String(err && err.message)
      });
      writeJournal();
    }
  }

  const remaining = journal.operations.filter((o) => o.outcome === 'SKIPPED' || o.outcome === 'DEFERRED');
  const failures = journal.operations.filter((o) => o.outcome === 'FAILED');

  let code = 'PROVISIONING_APPLIED';
  let exitCode = 0;
  if (failures.length > 0) {
    code = performed.length > 0 ? 'PROVISIONING_PARTIAL' : 'PROVISIONING_FAILED';
    exitCode = performed.length > 0 ? 5 : 6;
  } else if (remaining.length > 0) {
    code = 'PROVISIONING_RECOVERY_REQUIRED';
    exitCode = 7;
  }

  journal.completedAt = new Date().toISOString();
  journal.code = code;
  writeJournal();

  return { code, exitCode, applied: performed.length > 0, performed, remaining, journalPath };
}

function main(argv) {
  const args = parseArgs(argv || process.argv.slice(2));
  const root = args.root || path.dirname(args.controllerDir);
  const plan = buildPlan({ controllerDir: args.controllerDir, root });

  if (plan.blockers.length > 0) {
    emit({ ok: false, code: 'PROVISIONING_PREFLIGHT_FAILED', blockers: plan.blockers, changes: plan.changes }, args.out);
    return 3;
  }

  const snapshot = captureSnapshot({ controllerRoot: plan.controllerRoot });
  const manifest = {
    schema: MANIFEST_SCHEMA,
    createdAt: new Date().toISOString(),
    applied: false,
    controllerRoot: plan.controllerRoot,
    changes: plan.changes
  };

  if (!args.apply) {
    emit({
      ok: true,
      code: 'PROVISIONING_DRY_RUN',
      applied: false,
      changeCount: plan.changes.length,
      changes: plan.changes,
      snapshot,
      manifest
    }, args.out);
    return 0;
  }

  // Apply requires an operator authorization bound to this exact plan. The
  // default refusal is preserved: without a verifiable authorization nothing is
  // mutated.
  const authPath = args.authorization;
  const pubPath = args.operatorPubkey;
  if (!authPath || !pubPath) {
    emit({
      ok: false,
      code: 'PROVISIONING_APPLY_NOT_AUTHORIZED',
      detail: 'apply requires --authorization and --operator-pubkey; run with --dry-run to inspect the plan',
      changes: plan.changes
    }, args.out);
    return 3;
  }

  let authorization;
  let publicKey;
  try {
    authorization = JSON.parse(fs.readFileSync(authPath, 'utf8'));
    publicKey = fs.readFileSync(pubPath, 'utf8');
  } catch (err) {
    emit({ ok: false, code: 'PROVISIONING_AUTHORIZATION_UNREADABLE', detail: String(err && err.message) }, args.out);
    return 4;
  }

  const verdict = verifyProvisioningAuthorization(authorization, {
    plan,
    publicKey,
    pinPath: args.pin,
    candidateTree: args.candidateTree,
    scope: 'PROVISION'
  });
  if (!verdict.ok) {
    emit({ ok: false, code: verdict.code, detail: verdict.detail, changes: plan.changes }, args.out);
    return 3;
  }

  const outcome = applyPlan(plan, { journalPath: args.journal, fingerprint: verdict.fingerprint, pinPath: args.pin });
  // Pin the operator key on first authorized use so a later run with a
  // different key is refused rather than silently trusted.
  if (args.pin && verdict.firstUse && outcome.applied) {
    try { writePin(args.pin, verdict.fingerprint); } catch { /* pin failure must not mask the apply result */ }
  }
  emit({
    ok: outcome.code === 'PROVISIONING_APPLIED',
    code: outcome.code,
    applied: outcome.applied,
    authorization: { fingerprint: verdict.fingerprint, firstUse: verdict.firstUse, planDigest: verdict.planDigest },
    performed: outcome.performed,
    remaining: outcome.remaining,
    journal: outcome.journalPath,
    snapshot,
    manifest
  }, args.out);
  return outcome.exitCode;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { parseArgs, buildPlan, captureSnapshot, applyPlan, main };
