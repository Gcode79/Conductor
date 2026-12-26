'use strict';

// Run-bound protected-anchor attestation request (additive).
//
// The historical ops-probe-run.ps1 derives its own timestamp probe id and the
// existing verifier check emits the anchor digest only, so neither can establish
// that an attestation belongs to a specific benchmark run. This module builds
// and validates the request that binds a probe to one reviewed commit, one
// successor freeze, the approved assignment, the frozen acceptance suite, the
// expected anchor digest, both prospective arm identities and a fresh challenge.
//
// It mints nothing, reads no protected file and executes no probe. It is a pure
// payload builder and validator so the binding can be reviewed and tested
// offline before any elevated invocation is requested.

const crypto = require('node:crypto');

const ARTIFACT = 'conductor-ops-probe-runbound-request';
const SCHEMA_VERSION = 1;
const SCOPE = 'READ_ONLY_PROTECTED_ANCHOR';
const MAX_DEADLINE_SECONDS = 300;
const ASSIGNMENT_SHA256 = 'ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8';
const ACCEPTANCE_SUITE_SHA256 = '950afe1ece1b2e182ac58104d4886e720668283bd3f7a0e8e5029f60280ae4b5';
const ANCHOR_DIGEST = '414b34cc';

const HEX64 = /^[0-9a-f]{64}$/;
const COMMIT_HEX = /^[0-9a-f]{40}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function buildRequest({
  sourceCommit,
  successorDigest,
  anchorDigest,
  armA,
  armB,
  operator,
  challenge = crypto.randomBytes(32).toString('hex'),
  nowMs = Date.now(),
  deadlineSeconds = MAX_DEADLINE_SECONDS
}) {
  return {
    artifact: ARTIFACT,
    schemaVersion: SCHEMA_VERSION,
    status: 'PREPARED',
    scope: SCOPE,
    challenge,
    issuedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + deadlineSeconds * 1000).toISOString(),
    deadlineSeconds,
    sourceCommit,
    successorDigest,
    assignmentSha256: ASSIGNMENT_SHA256,
    acceptanceSuiteSha256: ACCEPTANCE_SUITE_SHA256,
    anchorDigest,
    arms: { A: armA, B: armB },
    operator
  };
}

function validateRequest(payload, opts = {}) {
  const { nowMs = Date.now() } = opts;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return deny('REQUEST_MALFORMED');
  if (payload.artifact !== ARTIFACT) return deny('REQUEST_ARTIFACT');
  if (payload.schemaVersion !== SCHEMA_VERSION) return deny('REQUEST_SCHEMA');
  if (payload.status !== 'PREPARED') return deny('REQUEST_STATUS');
  if (payload.scope !== SCOPE) return deny('REQUEST_SCOPE');
  if (!HEX64.test(String(payload.challenge || ''))) return deny('REQUEST_CHALLENGE');
  if (!COMMIT_HEX.test(String(payload.sourceCommit || ''))) return deny('REQUEST_SOURCE');
  if (!HEX64.test(String(payload.successorDigest || ''))) return deny('REQUEST_SUCCESSOR');
  if (!HEX64.test(String(payload.anchorDigest || ''))) return deny('REQUEST_ANCHOR');
  if (payload.assignmentSha256 !== ASSIGNMENT_SHA256) return deny('REQUEST_ASSIGNMENT');
  if (payload.acceptanceSuiteSha256 !== ACCEPTANCE_SUITE_SHA256) return deny('REQUEST_SUITE');
  if (typeof payload.operator !== 'string' || payload.operator.length === 0) return deny('REQUEST_OPERATOR');
  if (!Number.isSafeInteger(payload.deadlineSeconds)
    || payload.deadlineSeconds <= 0
    || payload.deadlineSeconds > MAX_DEADLINE_SECONDS) {
    return deny('REQUEST_DEADLINE');
  }
  if (typeof payload.issuedAt !== 'string' || !ISO_UTC.test(payload.issuedAt)) return deny('REQUEST_ISSUED');
  if (typeof payload.expiresAt !== 'string' || !ISO_UTC.test(payload.expiresAt)) return deny('REQUEST_EXPIRY');
  const expires = Date.parse(payload.expiresAt);
  if (!Number.isFinite(expires)) return deny('REQUEST_EXPIRY');
  if (expires <= nowMs) return deny('REQUEST_EXPIRED');
  const arms = payload.arms;
  if (!arms || typeof arms !== 'object' || Array.isArray(arms)) return deny('REQUEST_ARMS');
  if (!UUID_V4.test(String(arms.A || '')) || !UUID_V4.test(String(arms.B || ''))) return deny('REQUEST_ARMS');
  // The two arms must be distinct prospective identities. One identity bound to
  // both arms would let a single attestation stand for two runs.
  if (arms.A === arms.B) return deny('REQUEST_ARM_REPLAY');
  return { ok: true, code: 'REQUEST_BOUND', detail: null };
}

module.exports = {
  ARTIFACT,
  SCHEMA_VERSION,
  SCOPE,
  MAX_DEADLINE_SECONDS,
  ASSIGNMENT_SHA256,
  ACCEPTANCE_SUITE_SHA256,
  ANCHOR_DIGEST,
  buildRequest,
  validateRequest
};
