'use strict';

// Evidence validation engine: deterministic claim-to-evidence rules.
// Structural validation only - it does not "understand" arbitrary evidence
// semantics. A successful exit code is a signal, never proof of a claim.

const { sha256 } = require('./canonical');

function validateEvidence({ candidateHash, contract, claims, artifacts, trustedIdentities }) {
  const reasons = [];
  const artifactsById = new Map((artifacts || []).filter((a) => a && typeof a === 'object').map((a) => [a.id, a]));

  if (!contract || !Array.isArray(contract.requiredClaims)) {
    return { accepted: false, reasons: [{ claimId: null, reason: 'missing evidence contract' }] };
  }

  // Runtime identity (NEW-10): never opt-in. An artifact must be produced by an
  // identity that actually executed in this run - evidence from an impostor
  // never counts; an empty list therefore rejects all artifacts.
  const trusted = Array.isArray(trustedIdentities) ? trustedIdentities : [];
  for (const a of artifacts || []) {
    if (!a || typeof a !== 'object') {
      reasons.push({ claimId: null, reason: 'malformed artifact entry: not an object' });
      continue;
    }
    if (!trusted.includes(a.producedByIdentityHash)) {
      reasons.push({ claimId: null, artifactId: a.id, reason: `runtime identity mismatch: artifact ${a.id} produced by untrusted identity ${a.producedByIdentityHash}` });
    }
  }

  // Integrity: every artifact's content hash must match its content.
  for (const a of artifacts || []) {
    if (!a || typeof a !== 'object') continue;
    if (a.contentHash !== sha256(a.content)) {
      reasons.push({ claimId: null, artifactId: a.id, reason: `hash mismatch for artifact ${a.id}: content does not match contentHash` });
    }
  }

  // Candidate binding + relevance per referenced artifact.
  for (const claim of claims || []) {
    if (!claim || typeof claim !== 'object') {
      reasons.push({ claimId: null, reason: 'malformed claim entry: not an object' });
      continue;
    }
    for (const evId of claim.evidenceIds || []) {
      const a = artifactsById.get(evId);
      if (!a) {
        reasons.push({ claimId: claim.id, reason: `missing evidence: artifact ${evId} not recorded` });
        continue;
      }
      if (a.candidateHash !== candidateHash) {
        reasons.push({ claimId: claim.id, artifactId: a.id, reason: `evidence not candidate-bound: artifact belongs to ${a.candidateHash}, expected ${candidateHash}` });
      }
      if (a.claimKey !== claim.claimKey) {
        reasons.push({ claimId: claim.id, artifactId: a.id, reason: `irrelevant evidence: artifact claimKey ${a.claimKey} does not match ${claim.claimKey}` });
      }
      if (a.claimType !== claim.claimType) {
        reasons.push({ claimId: claim.id, artifactId: a.id, reason: `claim type mismatch: artifact ${a.id} is ${a.claimType}, claim declares ${claim.claimType}` });
      }
      if (a.kind === 'exit-code' || (a.content === '' && a.exitCode === 0)) {
        reasons.push({ claimId: claim.id, artifactId: a.id, reason: 'exit code alone does not satisfy a claim' });
      }
    }
    if (!claim.evidenceIds || claim.evidenceIds.length === 0) {
      reasons.push({ claimId: claim.id, reason: `missing evidence for claim ${claim.id} (${claim.claimType})` });
    }
  }

  // Contradictions: same (claimKey, candidate) with differing content hashes.
  const byKey = new Map();
  for (const a of artifacts || []) {
    if (!a || typeof a !== 'object' || !a.claimKey) continue;
    const key = `${a.claimKey}@${a.candidateHash}`;
    if (!byKey.has(key)) byKey.set(key, new Set());
    byKey.get(key).add(a.contentHash);
  }
  for (const [key, hashes] of byKey) {
    if (hashes.size > 1) reasons.push({ claimId: null, reason: `contradictory evidence for ${key}: ${hashes.size} distinct content hashes` });
  }

  // Contract coverage: each required claim type satisfied by enough valid evidence.
  for (const req of contract.requiredClaims) {
    const valid = (claims || []).filter((c) => c && typeof c === 'object' && c.claimType === req.claimType).flatMap((c) =>
      (c.evidenceIds || []).map((id) => artifactsById.get(id)).filter((a) =>
        a && a.contentHash === sha256(a.content) && a.candidateHash === candidateHash
        && a.claimKey === c.claimKey && a.kind !== 'exit-code'
      )
    );
    const distinct = new Set(valid.map((a) => a.id));
    if (distinct.size < (req.minEvidence ?? 1)) {
      reasons.push({ claimId: null, reason: `insufficient evidence for required claim type ${req.claimType}: ${distinct.size} < ${req.minEvidence ?? 1}` });
    }
  }

  return { accepted: reasons.length === 0, reasons };
}

function reviewDisposition({ producerIdentityHash, reviewerIdentityHash, reviewerRole, verdict }) {
  if (producerIdentityHash === reviewerIdentityHash) {
    return { accepted: false, reason: 'self-review rejected: independent acceptance requires a different identity from the producer', verdict };
  }
  if (reviewerRole !== 'Reviewer') {
    return { accepted: false, reason: `role ${reviewerRole} lacks independent acceptance authority`, verdict };
  }
  if (verdict !== 'accept') return { accepted: false, reason: `reviewer verdict: ${verdict || 'missing (defaults to reject)'}`, verdict };
  return { accepted: true, reason: 'independent acceptance', verdict };
}

module.exports = { validateEvidence, reviewDisposition, sha256 };
