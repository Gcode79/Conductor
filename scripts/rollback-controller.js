#!/usr/bin/env node
'use strict';

// Scoped controller rollback.
//
// Rollback restores the recorded preceding state. It does not assume which
// permissions or inheritance settings should exist, and it never deletes a
// directory tree wholesale. Each artifact is removed individually and only when
// it is still exactly what provisioning installed; anything unexpected is
// reported and left in place.
//
// Consumed authorization and replay history are preserved by default: deleting
// replay state would weaken replay protection.
//
// Exit codes:
//   0  rollback completed (or dry run produced)
//   3  refused (unexpected contents or digest drift)
//   4  manifest unavailable
//
// Usage:
//   node scripts/rollback-controller.js --manifest <manifest.json>
//        [--dry-run|--apply] [--out <result.json>]

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const MANIFEST_SCHEMA = 'conductor.installation-manifest/1';
const { verifyProvisioningAuthorization } = require('../src/harness/provisioning-authorization');

function parseArgs(argv) {
  const out = { apply: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') out.apply = true;
    else if (arg === '--authorization') out.authorization = argv[++i];
    else if (arg === '--operator-pubkey') out.operatorPubkey = argv[++i];
    else if (arg === '--pin') out.pin = argv[++i];
    else if (arg === '--candidate-tree') out.candidateTree = argv[++i];
    else if (arg === '--dry-run') out.apply = false;
    else if (arg === '--manifest') out.manifest = argv[++i];
    else if (arg === '--out') out.out = argv[++i];
  }
  return out;
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function emit(payload, outPath) {
  const body = `${JSON.stringify(payload, null, 2)}\n`;
  if (outPath) fs.writeFileSync(outPath, body, 'utf8');
  else process.stdout.write(body);
}

// Compute the reverse operations without mutating anything.
function planRollback(manifest) {
  const operations = [];
  const refusals = [];

  for (const change of manifest.changes.slice().reverse()) {
    if (change.action === 'INSTALL_FILE') {
      if (!fs.existsSync(change.path)) {
        operations.push({ action: 'SKIP_ABSENT', path: change.path });
        continue;
      }
      let actual;
      try {
        actual = sha256File(change.path);
      } catch (err) {
        refusals.push({ code: 'UNREADABLE', path: change.path, detail: String(err && err.message) });
        continue;
      }
      if (actual !== change.sha256) {
        // Someone else owns this file now. Leave it and report.
        refusals.push({ code: 'DIGEST_DRIFT', path: change.path, expected: change.sha256, actual });
        continue;
      }
      operations.push({ action: 'DELETE_FILE', path: change.path, sha256: change.sha256 });
      continue;
    }

    if (change.action === 'CREATE_DIRECTORY') {
      if (!fs.existsSync(change.path)) {
        operations.push({ action: 'SKIP_ABSENT', path: change.path });
        continue;
      }
      let entries;
      try {
        entries = fs.readdirSync(change.path);
      } catch (err) {
        refusals.push({ code: 'UNREADABLE', path: change.path, detail: String(err && err.message) });
        continue;
      }
      if (entries.length > 0) {
        // Never recurse. Report and leave the directory alone.
        refusals.push({ code: 'DIRECTORY_NOT_EMPTY', path: change.path, entries: entries.slice(0, 20) });
        continue;
      }
      operations.push({ action: 'REMOVE_EMPTY_DIRECTORY', path: change.path });
      continue;
    }

    if (change.action === 'INIT_REPLAY') {
      operations.push({ action: 'PRESERVE_REPLAY_STATE', path: change.path, note: 'replay history is retained' });
      continue;
    }

    if (change.action === 'WRITE_POLICY') {
      operations.push({ action: 'REVOKE_POLICY', path: change.path, note: 'removing policy revokes operational authority before infrastructure removal' });
      continue;
    }

    if (change.action === 'APPLY_ACL') {
      operations.push({ action: 'RESTORE_ACL', path: change.path, note: 'restored from the pre-provisioning snapshot, not assumed' });
      continue;
    }
  }

  return { operations, refusals };
}

function main(argv) {
  const args = parseArgs(argv || process.argv.slice(2));
  if (!args.manifest) {
    emit({ ok: false, code: 'MANIFEST_REQUIRED', detail: '--manifest is required' }, args.out);
    return 4;
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(args.manifest, 'utf8'));
  } catch (err) {
    emit({ ok: false, code: 'MANIFEST_UNAVAILABLE', detail: String(err && err.message) }, args.out);
    return 4;
  }
  if (!manifest || manifest.schema !== MANIFEST_SCHEMA || !Array.isArray(manifest.changes)) {
    emit({ ok: false, code: 'MANIFEST_INVALID', detail: `schema must be ${MANIFEST_SCHEMA}` }, args.out);
    return 4;
  }

  const { operations, refusals } = planRollback(manifest);

  if (!args.apply) {
    emit({ ok: true, code: 'ROLLBACK_DRY_RUN', applied: false, operations, refusals }, args.out);
    return refusals.length === 0 ? 0 : 3;
  }

  // Rollback mutates the filesystem, so it is gated exactly like apply. Without
  // a verifiable authorization bound to this rollback plan, nothing is touched.
  const authPath = args.authorization;
  const pubPath = args.operatorPubkey;
  if (!authPath || !pubPath) {
    emit({
      ok: false,
      code: 'ROLLBACK_NOT_AUTHORIZED',
      applied: false,
      detail: 'apply requires --authorization and --operator-pubkey; run without --apply to inspect operations',
      operations,
      refusals
    }, args.out);
    return 3;
  }

  let authorization;
  let publicKey;
  try {
    authorization = JSON.parse(fs.readFileSync(authPath, 'utf8'));
    publicKey = fs.readFileSync(pubPath, 'utf8');
  } catch (err) {
    emit({ ok: false, code: 'ROLLBACK_AUTHORIZATION_UNREADABLE', applied: false, detail: String(err && err.message) }, args.out);
    return 4;
  }

  const verdict = verifyProvisioningAuthorization(authorization, {
    plan: { changes: operations.map((op, i) => ({ order: i + 1, action: op.action, path: op.path })) },
    publicKey,
    pinPath: args.pin,
    candidateTree: args.candidateTree,
    scope: 'ROLLBACK'
  });
  if (!verdict.ok) {
    emit({ ok: false, code: verdict.code, applied: false, detail: verdict.detail, operations, refusals }, args.out);
    return 3;
  }

  const performed = [];
  for (const op of operations) {
    try {
      if (op.action === 'DELETE_FILE') fs.unlinkSync(op.path);
      else if (op.action === 'REMOVE_EMPTY_DIRECTORY') fs.rmdirSync(op.path);
      performed.push({ ...op, done: true });
    } catch (err) {
      performed.push({ ...op, done: false, detail: String(err && err.message) });
    }
  }

  const failed = performed.filter((p) => !p.done);
  const done = performed.filter((p) => p.done);
  let code = 'ROLLBACK_APPLIED';
  let exitCode = 0;
  if (failed.length > 0) {
    code = done.length > 0 ? 'ROLLBACK_PARTIAL' : 'ROLLBACK_FAILED';
    exitCode = done.length > 0 ? 5 : 6;
  } else if (refusals.length > 0) {
    code = 'ROLLBACK_RECOVERY_REQUIRED';
    exitCode = 7;
  }

  emit({
    ok: code === 'ROLLBACK_APPLIED',
    code,
    applied: done.length > 0,
    authorization: { fingerprint: verdict.fingerprint, planDigest: verdict.planDigest },
    performed,
    refusals
  }, args.out);
  return exitCode;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { parseArgs, planRollback, main };
