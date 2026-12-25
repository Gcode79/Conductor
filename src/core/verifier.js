'use strict';

// Independent verifier identity binding and protected evidence validation.
//
// Resolves the self-verification limitation WITHOUT weakening the completion
// gate: a verification is only accepted when an independent, registered verifier
// is bound to the exact evidence bytes it claims to have verified.
//
// A binding is accepted only if ALL of the following hold:
//   1. the verifier identity is present and well formed;
//   2. the verifier is not the producer (independence, by identity);
//   3. the verifier is not a self/placeholder alias;
//   4. the verifier is registered in the trusted verifier registry;
//   5. the registry is anchored to an independently protected trust digest;
//   6. the bound evidence hash equals the hash recomputed from the evidence bytes;
//   7. when a protected manifest is supplied, the manifest pins the same hash.
//
// Nothing here trusts a label. Every check recomputes from content.

const { sha256 } = require('./canonical');
const fs = require('node:fs');

const SELF_ALIASES = /^(self|self-review|self review|agent-self|agent self|none|n\/a|na|tbd|-|unknown)$/i;
const SHA256_HEX = /^[0-9a-f]{64}$/i;

// Identities are compared in a canonical form so that casing, padding and
// separator differences cannot be used to present one identity as two.
function normalizeIdentity(id) {
  if (id === undefined || id === null) return '';
  return String(id).trim().toLowerCase().replace(/[\s_]+/g, '-');
}

// Manifest keys are compared in a canonical form so one file pinned twice under
// different path spellings is detected rather than silently resolved.
function normalizeManifestKey(key) {
  if (key === undefined || key === null) return '';
  return String(key).trim().replace(/\//g, '\\').replace(/\\+/g, '\\').replace(/\\+$/, '').toLowerCase();
}

// A producer identity may be recorded as a digest of the producing identity
// rather than the identity itself. Comparing only the raw strings would let a
// producer verify its own work whenever the two representations differ.
function identitiesMatch(producerId, verifierId) {
  const producer = normalizeIdentity(producerId);
  const verifier = normalizeIdentity(verifierId);
  if (!producer || !verifier) return false;
  if (producer === verifier) return true;
  if (SHA256_HEX.test(producer) && sha256(verifier) === producer) return true;
  return false;
}

// The digest that anchors a registry. Callers pin this value in a protected
// location; a registry whose entries do not reproduce it is not anchored.
function computeRegistryDigest(trusted = []) {
  const ids = (Array.isArray(trusted) ? trusted : [])
    .filter((v) => v && typeof v.id === 'string' && v.id.length > 0 && !SELF_ALIASES.test(v.id))
    .map((v) => normalizeIdentity(v.id))
    .sort();
  return sha256(JSON.stringify(ids));
}

// Load an anchor from an independently protected source on disk. A digest
// computed from the caller's own registry data is not an anchor: a caller that
// supplies both the registry and the digest can always make them agree. The
// anchor must therefore be read from a protected file, and that file must be
// self-consistent (its declared digest must match its own trusted list).
function loadProtectedAnchor(anchorPath) {
  if (typeof anchorPath !== 'string' || anchorPath.length === 0) {
    return { ok: false, code: 'MISSING_ANCHOR_SOURCE', reason: 'a protected anchor path is required' };
  }
  let raw;
  try {
    raw = fs.readFileSync(anchorPath, 'utf8');
  } catch (e) {
    return { ok: false, code: 'MISSING_ANCHOR_SOURCE', reason: `anchor not readable: ${e.message}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, code: 'INVALID_ANCHOR_SOURCE', reason: 'anchor is not valid JSON' };
  }
  if (!parsed || !Array.isArray(parsed.trusted) || typeof parsed.digest !== 'string') {
    return { ok: false, code: 'INVALID_ANCHOR_SOURCE', reason: 'anchor must declare trusted[] and digest' };
  }
  const recomputed = computeRegistryDigest(parsed.trusted);
  if (recomputed !== parsed.digest.toLowerCase()) {
    return { ok: false, code: 'ANCHOR_SELF_INCONSISTENT', reason: 'anchor digest does not match its own trusted list' };
  }
  return { ok: true, code: 'OK', digest: recomputed, trusted: parsed.trusted };
}

function createVerifierRegistry({ trusted = [], anchor = null, anchorPath = null } = {}) {
  const entries = new Map();
  for (const v of trusted) {
    if (!v || typeof v.id !== 'string' || v.id.length === 0) continue;
    if (SELF_ALIASES.test(v.id)) continue;
    entries.set(normalizeIdentity(v.id), Object.freeze({ id: v.id, role: v.role || 'verifier', organisation: v.organisation || null }));
  }
  const digest = computeRegistryDigest(trusted);

  // anchored is true only when the digest was confirmed against a protected
  // on-disk anchor. A caller-supplied digest is recorded for diagnostics but
  // never marks the registry as anchored.
  let anchored = false;
  let anchorSource = null;
  let anchorReason = null;
  if (anchorPath) {
    const loaded = loadProtectedAnchor(anchorPath);
    if (loaded.ok) {
      anchorSource = anchorPath;
      anchored = loaded.digest === digest;
      if (!anchored) anchorReason = 'protected anchor digest does not match the supplied trusted list';
    } else {
      anchorReason = loaded.reason;
    }
  } else if (typeof anchor === 'string' && anchor.length > 0) {
    anchorSource = 'caller-supplied';
    anchorReason = 'caller-supplied digest is not an independent anchor';
  } else {
    anchorReason = 'no anchor source supplied';
  }

  return Object.freeze({
    isTrusted: (id) => typeof id === 'string' && entries.has(normalizeIdentity(id)),
    get: (id) => entries.get(normalizeIdentity(id)) || null,
    list: () => [...entries.values()].map((v) => v.id),
    size: entries.size,
    digest,
    anchored,
    anchorSource,
    anchorReason
  });
}

// Bind a verifier identity to the exact evidence content it verified.
function bindVerification({ producerId, verifierId, evidenceId, evidenceContent }) {
  if (typeof evidenceContent !== 'string' && !Buffer.isBuffer(evidenceContent)) {
    return { ok: false, code: 'MISSING_EVIDENCE', reason: 'evidence content is required to bind a verification' };
  }
  if (typeof verifierId !== 'string' || verifierId.length === 0) {
    return { ok: false, code: 'MISSING_VERIFIER', reason: 'verifier identity is required' };
  }
  return {
    ok: true,
    binding: Object.freeze({
      producerId: producerId ?? null,
      verifierId,
      evidenceId: evidenceId ?? null,
      evidenceHash: sha256(evidenceContent),
      boundAt: new Date().toISOString()
    })
  };
}

// Canonicalise manifest keys and refuse ambiguous entries. A file pinned twice
// with different hashes is a hard failure: selecting one of the two would let a
// tampered artifact hide behind whichever spelling happens to match.
function normalizeManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') {
    return { ok: false, code: 'MISSING_MANIFEST', reason: 'protected evidence manifest is required', map: null, conflicts: [] };
  }
  const map = new Map();
  const conflicts = [];
  for (const [key, value] of Object.entries(manifest)) {
    const canonical = normalizeManifestKey(key);
    const hash = String(value).toLowerCase();
    if (!map.has(canonical)) {
      map.set(canonical, { key, hash });
      continue;
    }
    const existing = map.get(canonical);
    if (existing.hash !== hash) {
      conflicts.push({ canonical, keys: [existing.key, key], hashes: [existing.hash, hash] });
    }
  }
  if (conflicts.length > 0) {
    return { ok: false, code: 'AMBIGUOUS_MANIFEST', reason: `manifest pins ${conflicts.length} file(s) with conflicting hashes`, map, conflicts };
  }
  return { ok: true, code: 'OK', map, conflicts: [] };
}

function validateVerification({ producerId, binding, registry, evidenceContent, manifest }) {
  if (!binding || typeof binding !== 'object') {
    return { ok: false, code: 'MISSING_VERIFIER', reason: 'no verification binding supplied' };
  }
  const { verifierId, evidenceHash } = binding;

  if (typeof verifierId !== 'string' || verifierId.length === 0) {
    return { ok: false, code: 'MISSING_VERIFIER', reason: 'verifier identity missing' };
  }
  if (SELF_ALIASES.test(verifierId)) {
    return { ok: false, code: 'SELF_VERIFICATION', reason: `verifier "${verifierId}" is a self/placeholder alias` };
  }
  if (identitiesMatch(producerId, verifierId)) {
    return { ok: false, code: 'SELF_VERIFICATION', reason: `verifier "${verifierId}" is the producer - not independent` };
  }
  if (!registry || typeof registry.isTrusted !== 'function' || !registry.isTrusted(verifierId)) {
    return { ok: false, code: 'UNTRUSTED_VERIFIER', reason: `verifier "${verifierId}" is not in the trusted verifier registry` };
  }
  if (registry.anchored !== true) {
    return { ok: false, code: 'UNANCHORED_VERIFIER_REGISTRY', reason: 'verifier registry is not anchored to a protected trust digest' };
  }
  if (typeof evidenceHash !== 'string' || !SHA256_HEX.test(evidenceHash)) {
    return { ok: false, code: 'INVALID_ARTIFACT_HASH', reason: 'bound evidence hash is not a 64-hex sha256 digest' };
  }
  if (evidenceContent === undefined || evidenceContent === null) {
    return { ok: false, code: 'MISSING_EVIDENCE', reason: 'evidence content unavailable for revalidation' };
  }
  const recomputed = sha256(evidenceContent);
  if (recomputed !== evidenceHash.toLowerCase()) {
    return { ok: false, code: 'EVIDENCE_HASH_MISMATCH', reason: `bound hash ${evidenceHash.slice(0, 12)}... does not match recomputed ${recomputed.slice(0, 12)}...` };
  }
  if (manifest) {
    const normalized = normalizeManifest(manifest);
    if (!normalized.ok) {
      return { ok: false, code: normalized.code, reason: normalized.reason };
    }
    const key = binding.evidenceId;
    if (!key || !normalized.map.has(normalizeManifestKey(key))) {
      return { ok: false, code: 'UNPROTECTED_EVIDENCE', reason: `evidence "${key}" is not pinned in the protected manifest` };
    }
    const pinned = normalized.map.get(normalizeManifestKey(key));
    if (pinned.hash !== recomputed) {
      return { ok: false, code: 'PROTECTED_MANIFEST_MISMATCH', reason: `protected manifest hash for "${key}" does not match the evidence bytes` };
    }
  }
  return { ok: true, code: 'VERIFIED', reason: `independently verified by ${verifierId}`, verifier: registry.get(verifierId) };
}

// Validate every pinned evidence item against its manifest hash.
function validateProtectedEvidence({ manifest, readEvidence }) {
  if (!manifest || typeof manifest !== 'object') {
    return { ok: false, code: 'MISSING_MANIFEST', reason: 'protected evidence manifest is required', checked: 0, failures: [] };
  }
  const normalized = normalizeManifest(manifest);
  if (!normalized.ok) {
    return { ok: false, code: normalized.code, reason: normalized.reason, checked: 0, failures: normalized.conflicts };
  }
  const failures = [];
  let checked = 0;
  for (const [id, expected] of normalized.map) {
    checked += 1;
    let content;
    try {
      content = readEvidence(id);
    } catch (e) {
      failures.push({ id, code: 'MISSING_EVIDENCE', reason: e.message });
      continue;
    }
    if (content === undefined || content === null) {
      failures.push({ id, code: 'MISSING_EVIDENCE', reason: 'evidence not readable' });
      continue;
    }
    const actual = sha256(content);
    if (actual !== String(expected.hash).toLowerCase()) {
      failures.push({ id, code: 'PROTECTED_MANIFEST_MISMATCH', reason: `expected ${String(expected.hash).slice(0, 12)}... got ${actual.slice(0, 12)}...` });
    }
  }
  if (checked === 0) {
    return { ok: false, code: 'EMPTY_MANIFEST', reason: 'protected evidence manifest pins no evidence', checked, failures };
  }
  return { ok: failures.length === 0, code: failures.length ? 'PROTECTED_EVIDENCE_FAILED' : 'VERIFIED', checked, failures };
}

// Validate every artifact of a completed step against independent verification.
// A step with no artifacts cannot be accepted under an accountability context:
// there is nothing to verify, so the claim is unsupported.
//
// requireManifest is set by production callers: a step whose artifacts are all
// verified but whose hashes are not pinned in a protected manifest is not
// accepted, because nothing anchors the evidence to a trusted baseline.
function validateStepAccountability({ stepId, role, producerIdentity, result, registry, manifest, requireManifest = false }) {
  const artifacts = Array.isArray(result?.artifacts) ? result.artifacts : [];
  if (artifacts.length === 0) {
    return { ok: false, code: 'MISSING_EVIDENCE', reason: 'completed step produced no artifacts to verify' };
  }
  for (const artifact of artifacts) {
    const binding = artifact.verification;
    const content = artifact.content;
    const verdict = validateVerification({
      producerId: artifact.producedByIdentityHash || producerIdentity,
      binding,
      registry,
      evidenceContent: content,
      manifest
    });
    if (!verdict.ok) {
      return { ok: false, code: verdict.code, reason: `${artifact.id || 'artifact'}: ${verdict.reason}` };
    }
  }
  if (requireManifest && !manifest) {
    return { ok: false, code: 'MISSING_MANIFEST', reason: 'production acceptance requires a protected evidence manifest' };
  }
  return { ok: true, code: 'VERIFIED', reason: `${artifacts.length} artifact(s) independently verified` };
}

module.exports = {
  createVerifierRegistry,
  computeRegistryDigest,
  loadProtectedAnchor,
  bindVerification,
  validateVerification,
  validateProtectedEvidence,
  validateStepAccountability,
  normalizeIdentity,
  normalizeManifestKey,
  normalizeManifest,
  identitiesMatch,
  SELF_ALIASES
};
