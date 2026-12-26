'use strict';

// Independent SOP requirement verification.
//
// The adapter reports what it observed. It does not get to declare that a
// requirement was met. This module derives the facts the SOP gate consumes from
// evidence the runtime can independently check:
//
//   - verified artifacts, bound to the candidate and to the producing identity
//   - the accountability verdict
//   - an independent review attestation from a role that did not produce the work
//
// A requirement with no independent backing is reported unverified. It is never
// filled in from the adapter's own compliance report, and it is never filled in
// from the SOP's declaration of what was required.

const crypto = require('node:crypto');

function digestOf(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

function norm(v) {
  return String(v === undefined || v === null ? '' : v).toLowerCase().trim();
}

function covers(declared, provided) {
  const have = new Set((Array.isArray(provided) ? provided : []).map(norm).filter(Boolean));
  const missing = [];
  for (const item of Array.isArray(declared) ? declared : []) {
    const key = norm(item);
    if (!key) continue;
    let hit = have.has(key);
    if (!hit) {
      for (const h of have) {
        if (h.includes(key) || key.includes(h)) {
          hit = true;
          break;
        }
      }
    }
    if (!hit) missing.push(item);
  }
  return missing;
}

// An independent review attestation is only independent when the reviewer is a
// different role from the producer and the attestation is bound to the same
// candidate and contract.
function reviewIsIndependent({ attestation, producerRole, candidateHash } = {}) {
  if (!attestation || typeof attestation !== 'object') {
    return { ok: false, code: 'REVIEW_ATTESTATION_MISSING', detail: null };
  }
  if (attestation.role === producerRole) {
    return { ok: false, code: 'REVIEW_SELF_APPROVAL', detail: `${attestation.role} reviewed its own work` };
  }
  if (attestation.candidateHash !== candidateHash) {
    return { ok: false, code: 'REVIEW_CANDIDATE_MISMATCH', detail: null };
  }
  if (attestation.verdict !== 'accept') {
    return { ok: false, code: 'REVIEW_REJECTED', detail: attestation.reason || null };
  }
  return { ok: true, code: 'REVIEW_INDEPENDENT', detail: null };
}

// A favourable verdict is not evidence. An attestation that claims complete SOP
// coverage must be backed by independently observed evidence records, each bound
// to the run, task, candidate, execution attempt and verification identity it
// speaks for. A coverage claim with no matching record is unsupported and the
// attestation cannot establish compliance.
function reviewEvidenceSupported({ attestation, reviewEvidence, expected } = {}) {
  if (!attestation || typeof attestation !== 'object') {
    return { ok: false, code: 'REVIEW_ATTESTATION_MISSING', detail: null, supported: [], unsupported: [] };
  }
  const covers = Array.isArray(attestation.covers) ? attestation.covers.map(norm).filter(Boolean) : [];
  if (covers.length === 0) {
    return { ok: false, code: 'REVIEW_COVERAGE_EMPTY', detail: null, supported: [], unsupported: [] };
  }
  const records = Array.isArray(reviewEvidence) ? reviewEvidence.filter((r) => r && typeof r === 'object') : [];
  if (records.length === 0) {
    return { ok: false, code: 'REVIEW_EVIDENCE_MISSING', detail: 'no independently observed evidence supplied', supported: [], unsupported: covers };
  }
  const exp = expected && typeof expected === 'object' ? expected : {};
  const supported = [];
  const unsupported = [];
  for (const claim of covers) {
    const match = records.find((r) => {
      if (exp.runId !== undefined && r.runId !== exp.runId) return false;
      if (exp.stepId !== undefined && r.stepId !== undefined && r.stepId !== exp.stepId) return false;
      if (exp.candidateHash !== undefined && r.candidateHash !== exp.candidateHash) return false;
      if (exp.attempt !== undefined && r.attempt !== undefined && r.attempt !== exp.attempt) return false;
      if (attestation.verificationId !== undefined && r.verificationId !== attestation.verificationId) return false;
      return typeof r.contentHash === 'string' && r.contentHash.length === 64;
    });
    if (match) supported.push(claim);
    else unsupported.push(claim);
  }
  if (unsupported.length > 0) {
    return {
      ok: false,
      code: 'REVIEW_EVIDENCE_UNSUPPORTED',
      detail: `unsupported coverage: ${unsupported.join(',')}`,
      supported,
      unsupported
    };
  }
  return { ok: true, code: 'REVIEW_EVIDENCE_SUPPORTED', detail: null, supported, unsupported: [] };
}

// Build the facts for enforceFullSop from independently observed evidence only.
function deriveFacts({
  sop,
  contract,
  artifacts,
  accountability,
  reviewAttestation,
  reviewEvidence,
  evidenceBinding,
  producerRole,
  candidateHash,
  outcome,
  runtimeFacts
} = {}) {
  const verifiedArtifacts = Array.isArray(artifacts) ? artifacts : [];
  const artifactClaims = [...new Set(verifiedArtifacts.map((a) => a.claimType).filter(Boolean))];
  const review = reviewIsIndependent({ attestation: reviewAttestation, producerRole, candidateHash });
  // Coverage claims only count when independently observed evidence backs them.
  const support = reviewEvidenceSupported({
    attestation: reviewAttestation,
    reviewEvidence,
    expected: { candidateHash, ...(evidenceBinding && typeof evidenceBinding === 'object' ? evidenceBinding : {}) }
  });
  // Facts the runtime established itself by performing the check. These are not
  // adapter claims: the runtime ran the gate and recorded the result.
  const own = runtimeFacts && typeof runtimeFacts === 'object' ? runtimeFacts : {};
  const ownInputs = Array.isArray(own.inputs) ? own.inputs : [];
  const ownPrereqs = Array.isArray(own.prerequisites) ? own.prerequisites : [];
  const ownVerifications = Array.isArray(own.verifications) ? own.verifications : [];
  const ownStages = Array.isArray(own.stages) ? own.stages : [];
  const ownArtifacts = Array.isArray(own.artifacts) ? own.artifacts : [];
  const ownQuality = Array.isArray(own.quality) ? own.quality : [];
  const ownAcceptance = Array.isArray(own.acceptance) ? own.acceptance : [];
  const ownHandoffs = Array.isArray(own.handoffs) ? own.handoffs : [];

  // Stages, quality, acceptance and handoffs are only satisfiable by an
  // independent review that explicitly covers them. Without one they stay empty
  // and the SOP gate reports them unverified.
  const reviewed = review.ok && support.ok && Array.isArray(reviewAttestation.covers)
    ? reviewAttestation.covers.map(norm)
    : [];

  const facts = {
    outcome: outcome === 'failed' ? 'failed' : 'succeeded',
    // Domain inputs and prerequisites are not observable by the runtime; they are
    // satisfied only when an independent reviewer attests to them, otherwise the
    // SOP gate reports them pending review rather than satisfied on the adapter's
    // word.
    inputs: [...new Set([...ownInputs, ...reviewed])],
    prerequisiteChecks: [
      ...(accountability && accountability.ok ? ['accountability-verified'] : []),
      ...ownPrereqs,
      ...reviewed
    ],
    skills: Array.isArray(contract && contract.skills) ? contract.skills.map((s) => s.name) : [],
    artifacts: [...new Set([...artifactClaims, ...ownArtifacts, ...reviewed])],
    verifications: [
      ...(accountability && accountability.ok ? ['accountability-verdict'] : []),
      ...(review.ok ? ['independent-review'] : []),
      ...ownVerifications,
      ...reviewed
    ],
    stages: [...new Set([...ownStages, ...reviewed])],
    quality: [...new Set([...ownQuality, ...reviewed])],
    acceptance: [...new Set([...ownAcceptance, ...reviewed])],
    handoffs: [...new Set([...ownHandoffs, ...reviewed])],
    failures: [],
    corrections: [],
    escalations: []
  };
  return { facts, review, support, artifactCount: verifiedArtifacts.length };
}

module.exports = {
  digestOf,
  covers,
  reviewIsIndependent,
  reviewEvidenceSupported,
  deriveFacts
};
