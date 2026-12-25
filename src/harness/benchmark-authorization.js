'use strict';

// Benchmark-scoped authorization contract (IR-05).
//
// The r46 qualification contract authorizes the proof.txt task. The comparative
// benchmark runs a different assignment, so it needs its own contract. This
// module binds that assignment, the endpoint, route, model, budgets, deadline,
// arm and disposable workspace, and it can never authorize production inference:
// the workspace must resolve inside the benchmark results root, the assignment
// hash must be the approved one, and the r46 proof.txt task is refused by name.
//
// It mints nothing. It only answers whether an operator-minted artifact, for one
// exact run identity, may proceed once.

const path = require('node:path');
const crypto = require('node:crypto');
const auth = require('./qualification-authorization.js');

const ASSIGNMENT_SHA256 = 'ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8';
const ARMS = Object.freeze(['A', 'B']);
const WORKSPACE_ROOT = path.join('sandbox', 'results');
const CONTRACT = 'benchmark-scoped-authorization';
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const R46_TASK = /create\s+proof\.txt/i;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function insideWorkspace(workspace) {
  if (typeof workspace !== 'string' || workspace.length === 0) return false;
  const resolved = path.resolve(workspace).toLowerCase();
  const root = path.resolve(WORKSPACE_ROOT).toLowerCase();
  return resolved === root || resolved.startsWith(`${root}${path.sep}`);
}

function authorizeAssignment(task) {
  if (typeof task !== 'string' || task.length === 0) return deny('BENCHMARK_ASSIGNMENT_MISSING');
  const sha256 = crypto.createHash('sha256').update(task).digest('hex');
  if (sha256 !== ASSIGNMENT_SHA256) return deny('BENCHMARK_ASSIGNMENT_MISMATCH', sha256);
  if (R46_TASK.test(task)) return deny('BENCHMARK_ASSIGNMENT_R46_TASK');
  return { ok: true, code: 'BENCHMARK_ASSIGNMENT_BOUND', detail: null, sha256 };
}

function validateBenchmarkAuthorization(artifact, opts = {}) {
  const { runId, arm, assignmentSha256, workspace, nowMs = Date.now() } = opts;
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) return deny('BENCHMARK_AUTH_MALFORMED');
  if (artifact.contract !== CONTRACT) return deny('BENCHMARK_AUTH_CONTRACT');
  if (artifact.status !== 'APPROVED') return deny('BENCHMARK_AUTH_STATUS');
  if (artifact.singleUse !== true) return deny('BENCHMARK_AUTH_SINGLE_USE');
  if (!ARMS.includes(artifact.arm)) return deny('BENCHMARK_AUTH_ARM');
  if (arm !== undefined && artifact.arm !== arm) return deny('BENCHMARK_AUTH_ARM_MISMATCH');
  if (typeof artifact.runId !== 'string' || !UUID_V4.test(artifact.runId)) return deny('BENCHMARK_AUTH_RUN_ID');
  if (runId !== undefined && artifact.runId !== runId) return deny('BENCHMARK_AUTH_RUN_MISMATCH');
  if (artifact.assignmentSha256 !== ASSIGNMENT_SHA256) return deny('BENCHMARK_AUTH_ASSIGNMENT');
  if (assignmentSha256 !== undefined && assignmentSha256 !== ASSIGNMENT_SHA256) {
    return deny('BENCHMARK_AUTH_ASSIGNMENT_MISMATCH');
  }
  if (artifact.routeId !== auth.ROUTE_ID) return deny('BENCHMARK_AUTH_ROUTE');
  if (artifact.providerModelId !== auth.PROVIDER_MODEL) return deny('BENCHMARK_AUTH_MODEL');
  if (artifact.endpoint !== auth.ENDPOINT) return deny('BENCHMARK_AUTH_ENDPOINT');
  if (!Number.isSafeInteger(artifact.maxCalls) || artifact.maxCalls <= 0) return deny('BENCHMARK_AUTH_CALLS');
  if (artifact.maxCalls > auth.MAX_CALLS) return deny('BENCHMARK_AUTH_CALLS');
  if (!Number.isSafeInteger(artifact.deadlineMs) || artifact.deadlineMs <= 0) return deny('BENCHMARK_AUTH_DEADLINE');
  if (artifact.deadlineMs > auth.DEADLINE_MS) return deny('BENCHMARK_AUTH_DEADLINE');
  if (artifact.maxCostUsd !== 0) return deny('BENCHMARK_AUTH_COST');
  if (artifact.paidFallback !== false) return deny('BENCHMARK_AUTH_FALLBACK');
  if (artifact.attempts !== 1) return deny('BENCHMARK_AUTH_ATTEMPTS');
  if (typeof artifact.expiresAt !== 'string' || !ISO_UTC.test(artifact.expiresAt)) {
    return deny('BENCHMARK_AUTH_EXPIRY');
  }
  const expires = Date.parse(artifact.expiresAt);
  if (!Number.isFinite(expires)) return deny('BENCHMARK_AUTH_EXPIRY');
  if (expires <= nowMs) return deny('BENCHMARK_AUTH_EXPIRED');
  const ws = workspace === undefined ? artifact.workspace : workspace;
  if (!insideWorkspace(ws)) return deny('BENCHMARK_AUTH_WORKSPACE_SCOPE');
  if (artifact.production === true) return deny('BENCHMARK_AUTH_PRODUCTION');
  return { ok: true, code: 'BENCHMARK_AUTHORIZED', detail: null, runId: artifact.runId, arm: artifact.arm };
}

function distinctArms(first, second) {
  if (!first || !second) return deny('BENCHMARK_ARM_MISSING');
  if (first.arm === second.arm) return deny('BENCHMARK_ARM_DUPLICATE');
  if (first.runId === second.runId) return deny('BENCHMARK_RUN_REPLAY');
  return { ok: true, code: 'BENCHMARK_ARMS_DISTINCT', detail: null };
}

module.exports = {
  ASSIGNMENT_SHA256,
  ARMS,
  WORKSPACE_ROOT,
  CONTRACT,
  insideWorkspace,
  authorizeAssignment,
  validateBenchmarkAuthorization,
  distinctArms
};
