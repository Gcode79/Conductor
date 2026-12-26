'use strict';

// Versioned benchmark execution record.
//
// Both arms emit the same schema, so an aggregate can compare them and the
// evidence validator can evaluate them without a per-arm special case. The
// record carries the five mandatory checks, the exact two required artifacts
// with digests recomputed from the bytes on disk, and the independent
// validation binding. A record that cannot be completed is written with the
// refusal verdict rather than omitted, so a refused run is reconciled instead of
// disappearing.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const evidence = require('../../scripts/ci/benchmark-evidence');

const SCHEMA_VERSION = evidence.SCHEMA_VERSION;
const REQUIRED_ARTIFACTS = evidence.REQUIRED_ARTIFACTS;
const REQUIRED_CHECKS = evidence.REQUIRED_CHECKS;
const VERIFIER_ID = 'verifier-independent-01';

// The five mandatory checks are derived from the runner's own steps. A step that
// did not run leaves its check unsatisfied, which is a failure rather than an
// omission.
const DEFAULT_CHECK_MAP = Object.freeze({
  'assignment-integrity': ['E0.2', 'S0.2'],
  'workspace-isolation': ['E1.2', 'S1.2'],
  'transport-interception': ['E5.3', 'S5.3'],
  'artifact-capture': ['E6.1', 'E6.2', 'S6.1', 'S6.2'],
  'acceptance-suite': ['E6.4', 'S6.4']
});

function digestOf(file) {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  } catch {
    return null;
  }
}

function buildChecks(steps, checkMap) {
  const byId = new Map((steps || []).map((s) => [s.id, s]));
  return REQUIRED_CHECKS.map((id) => {
    const ids = (checkMap && checkMap[id]) || DEFAULT_CHECK_MAP[id] || [];
    const present = ids.filter((x) => byId.has(x));
    const ok = present.length === ids.length && present.every((x) => byId.get(x).ok === true);
    return { id, ok, from: ids };
  });
}

function buildArtifacts(resultsDir) {
  const out = [];
  for (const name of REQUIRED_ARTIFACTS) {
    const sha256 = digestOf(path.join(resultsDir, name));
    if (sha256) out.push({ path: name, sha256 });
  }
  return out;
}

function buildExecutionRecord({
  runId,
  arm,
  steps,
  resultsDir,
  verdict,
  negative = 'none',
  live = false,
  assignmentSha256,
  sourceCommit,
  acceptanceSuiteSha256,
  acceptancePath = 'acceptance.json',
  measurement = null,
  checkMap = null
}) {
  const artifacts = buildArtifacts(resultsDir);
  const acceptanceSha256 = digestOf(path.join(resultsDir, acceptancePath));
  const record = {
    schemaVersion: SCHEMA_VERSION,
    runId,
    arm,
    negative,
    live,
    assignmentSha256,
    sourceCommit,
    acceptanceSuiteSha256,
    executionIdentity: `conductor-benchmark-runner-arm-${arm}`,
    verdict,
    steps: (steps || []).map((s) => ({ id: s.id, ok: s.ok, detail: s.detail })),
    checks: buildChecks(steps, checkMap),
    artifacts
  };
  if (acceptanceSha256) {
    record.independentValidation = {
      verifierId: VERIFIER_ID,
      producerId: record.executionIdentity,
      acceptancePath,
      acceptanceSha256
    };
  }
  if (measurement) record.measurement = measurement;
  return record;
}

function writeExecutionRecord(resultsDir, record) {
  const file = path.join(resultsDir, 'benchmark-execution.json');
  fs.writeFileSync(file, JSON.stringify(record, null, 2), 'utf8');
  return file;
}

module.exports = {
  SCHEMA_VERSION,
  VERIFIER_ID,
  DEFAULT_CHECK_MAP,
  buildChecks,
  buildArtifacts,
  buildExecutionRecord,
  writeExecutionRecord
};
