'use strict';

// Artifact-bound professional handoff contract.
//
// A completed professional task must hand its successor a machine-readable
// record of what it actually produced, not a prose summary. A digest-only
// summary is insufficient: the receiver cannot tell which artifacts exist, what
// they hash to, or whether they belong to the candidate under test.
//
// This module builds that record from evidence the runtime already holds and
// validates it before a dependent task may advance. Validation is fail-closed:
// a missing field, a mismatched artifact identity, an artifact the producer
// never actually produced, a stale candidate binding or an inaccessible
// deliverable all reject the handoff.
//
// It introduces no new authority. The handoff is a description of work already
// accepted by the evidence gate and the SOP gate; it never authorizes anything.

const crypto = require('node:crypto');

// Every completed professional task must supply all of these. The list is the
// contract: a handoff missing any field is incomplete and is returned to the
// producing agent rather than silently accepted.
const REQUIRED_FIELDS = Object.freeze([
  'taskIdentity',
  'producingAgent',
  'leadershipRole',
  'objective',
  'acceptanceRequirements',
  'deliverables',
  'artifacts',
  'dependencies',
  'verification',
  'evidence',
  'limitations',
  'unresolvedFindings',
  'downstreamRequirements'
]);

// Fields that must carry at least one entry. The rest may legitimately be empty
// (a task with no known limitations says so with an empty list), but these
// describe the work itself and cannot be blank.
const NON_EMPTY_FIELDS = Object.freeze([
  'taskIdentity',
  'producingAgent',
  'leadershipRole',
  'objective',
  'acceptanceRequirements',
  'deliverables',
  'verification'
]);

function digestOf(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function asStringList(v) {
  return Array.isArray(v) ? v.filter(isNonEmptyString) : [];
}

// Build a handoff from a step the runtime has already accepted. Every value is
// derived from runtime-owned state; nothing is taken from the adapter's own
// account of its work.
function buildHandoff({
  runId,
  stepId,
  attempt,
  role,
  leadershipRole,
  sopId,
  objective,
  acceptanceRequirements,
  deliverables,
  artifacts,
  dependencies,
  verification,
  evidenceRefs,
  limitations,
  unresolvedFindings,
  downstreamRequirements,
  candidateHash,
  agentId
} = {}) {
  const artifactList = (Array.isArray(artifacts) ? artifacts : []).map((a) => ({
    id: a.id,
    claimType: a.claimType || null,
    contentHash: a.contentHash || null,
    bytes: typeof a.content === 'string' ? Buffer.byteLength(a.content, 'utf8') : (a.bytes ?? null),
    candidateHash: a.candidateHash || null
  }));

  const body = {
    taskIdentity: { runId, stepId, attempt: Number.isInteger(attempt) ? attempt : 1, sopId: sopId || null },
    producingAgent: { role, agentId: agentId || role, identity: `${role}:${stepId}:${attempt || 1}` },
    leadershipRole: leadershipRole || null,
    // The durable ledger stores handoffs verbatim. Persist only the objective
    // binding; the runtime passes the original objective separately to each
    // authorized in-memory dispatch. Never rewrite historical handoffs.
    objective: isNonEmptyString(objective) ? `sha256:${sha256(objective)}` : null,
    acceptanceRequirements: asStringList(acceptanceRequirements),
    deliverables: asStringList(deliverables),
    artifacts: artifactList,
    dependencies: Array.isArray(dependencies) ? dependencies : [],
    verification: asStringList(verification),
    evidence: asStringList(evidenceRefs),
    limitations: asStringList(limitations),
    unresolvedFindings: asStringList(unresolvedFindings),
    downstreamRequirements: asStringList(downstreamRequirements),
    candidateHash: candidateHash || null
  };
  return Object.freeze({ ...body, digest: digestOf(body) });
}

// Structural completeness only: does the handoff carry every required field,
// and do the fields that describe the work carry content?
function checkCompleteness(handoff) {
  if (!handoff || typeof handoff !== 'object') {
    return { ok: false, code: 'HANDOFF_MISSING', detail: null, missing: [...REQUIRED_FIELDS] };
  }
  const missing = REQUIRED_FIELDS.filter((f) => handoff[f] === undefined || handoff[f] === null);
  if (missing.length > 0) {
    return { ok: false, code: 'HANDOFF_INCOMPLETE', detail: `missing ${missing.join(',')}`, missing };
  }
  const empty = NON_EMPTY_FIELDS.filter((f) => {
    const v = handoff[f];
    if (isNonEmptyString(v)) return false;
    if (Array.isArray(v)) return asStringList(v).length === 0;
    if (v && typeof v === 'object') return Object.keys(v).length === 0;
    return true;
  });
  if (empty.length > 0) {
    return { ok: false, code: 'HANDOFF_FIELD_EMPTY', detail: `empty ${empty.join(',')}`, missing: empty };
  }
  return { ok: true, code: 'HANDOFF_COMPLETE', detail: null, missing: [] };
}

// Full validation. `producedArtifacts` is the set the runtime itself accepted
// for this step; an artifact in the handoff that is not in that set was never
// produced and is rejected as fabricated.
function validateHandoff({ handoff, expected, producedArtifacts } = {}) {
  const complete = checkCompleteness(handoff);
  if (!complete.ok) return complete;

  const exp = expected && typeof expected === 'object' ? expected : {};
  const ti = handoff.taskIdentity || {};
  if (isNonEmptyString(exp.runId) && ti.runId !== exp.runId) {
    return { ok: false, code: 'HANDOFF_TASK_MISMATCH', detail: `runId ${ti.runId} != ${exp.runId}`, missing: [] };
  }
  if (isNonEmptyString(exp.stepId) && ti.stepId !== exp.stepId) {
    return { ok: false, code: 'HANDOFF_TASK_MISMATCH', detail: `stepId ${ti.stepId} != ${exp.stepId}`, missing: [] };
  }
  // A handoff bound to another candidate is stale: its artifacts describe work
  // that is not the work under acceptance.
  if (isNonEmptyString(exp.candidateHash) && handoff.candidateHash !== exp.candidateHash) {
    return { ok: false, code: 'HANDOFF_STALE', detail: `candidate ${handoff.candidateHash} != ${exp.candidateHash}`, missing: [] };
  }
  // The digest must match the body: an edited handoff is not the one that was
  // produced.
  const { digest, ...body } = handoff;
  if (digestOf(body) !== digest) {
    return { ok: false, code: 'HANDOFF_DIGEST_MISMATCH', detail: null, missing: [] };
  }

  // A pre-hardening handoff with raw objective text cannot be replayed
  // as a current privacy-preserving handoff. Preserve it as historical
  // evidence; any recovery/migration requires a separately reviewed path.
  if (typeof handoff.objective !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(handoff.objective)) {
    return { ok: false, code: 'HANDOFF_OBJECTIVE_BINDING_INVALID', detail: null, missing: [] };
  }
  if (exp.objectiveDigest !== undefined && handoff.objective !== `sha256:${exp.objectiveDigest}`) {
    return { ok: false, code: 'HANDOFF_OBJECTIVE_MISMATCH', detail: null, missing: [] };
  }

  const produced = Array.isArray(producedArtifacts) ? producedArtifacts : [];
  const byId = new Map(produced.filter((a) => a && a.id).map((a) => [a.id, a]));
  for (const declared of handoff.artifacts) {
    if (!declared || !isNonEmptyString(declared.id)) {
      return { ok: false, code: 'HANDOFF_ARTIFACT_INVALID', detail: 'artifact without id', missing: [] };
    }
    const actual = byId.get(declared.id);
    if (!actual) {
      return { ok: false, code: 'HANDOFF_ARTIFACT_FABRICATED', detail: declared.id, missing: [] };
    }
    if (declared.contentHash !== actual.contentHash) {
      return { ok: false, code: 'HANDOFF_ARTIFACT_MISMATCH', detail: `${declared.id} hash`, missing: [] };
    }
    // The declared hash must also be the hash of the bytes actually held. This is
    // checked at the dependency gate, where the artifacts have already passed the
    // runtime's evidence gate; at production time the evidence gate owns that
    // classification and must not be preempted.
    if (exp.verifyBytes === true && typeof actual.content === 'string' && sha256(actual.content) !== declared.contentHash) {
      return { ok: false, code: 'HANDOFF_ARTIFACT_TAMPERED', detail: declared.id, missing: [] };
    }
    if (isNonEmptyString(exp.candidateHash) && declared.candidateHash !== exp.candidateHash) {
      return { ok: false, code: 'HANDOFF_ARTIFACT_STALE', detail: `${declared.id} candidate`, missing: [] };
    }
  }
  return { ok: true, code: 'HANDOFF_VALIDATED', detail: null, missing: [] };
}

// What a dependent step inherits. The receiver gets the producer's validated
// deliverables and artifact identities; it never has to reconstruct or guess
// them.
function inheritContext({ handoffs } = {}) {
  const list = Array.isArray(handoffs) ? handoffs.filter(Boolean) : [];
  const deliverables = [];
  const artifacts = [];
  const acceptance = [];
  const unresolved = [];
  const downstream = [];
  for (const h of list) {
    deliverables.push(...asStringList(h.deliverables));
    artifacts.push(...(Array.isArray(h.artifacts) ? h.artifacts : []));
    acceptance.push(...asStringList(h.acceptanceRequirements));
    unresolved.push(...asStringList(h.unresolvedFindings));
    downstream.push(...asStringList(h.downstreamRequirements));
  }
  const uniq = (a) => [...new Set(a)];
  return {
    ok: true,
    code: 'HANDOFF_CONTEXT_INHERITED',
    producerCount: list.length,
    deliverables: uniq(deliverables),
    artifacts,
    acceptanceRequirements: uniq(acceptance),
    unresolvedFindings: uniq(unresolved),
    downstreamRequirements: uniq(downstream)
  };
}

module.exports = {
  REQUIRED_FIELDS,
  NON_EMPTY_FIELDS,
  digestOf,
  sha256,
  buildHandoff,
  checkCompleteness,
  validateHandoff,
  inheritContext
};
