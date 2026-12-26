'use strict';

// Observation provenance (Priority 5).
//
// A quality observation counts only when a named mechanism produced it against a
// real artifact snapshot. A label is not evidence: the previous contract accepted
// a caller-supplied string ('tool', 'browser') as proof that a tool ran, so an
// application that was never built could reach acceptance. That path is removed.
//
// An observation record now carries the run it belongs to, the digest of the
// snapshot it observed, the mechanism that produced it, the counted results and
// the acceptance criteria it answers. The gate recomputes the record digest and
// the snapshot digest itself, so a caller-supplied digest proves nothing. A
// snapshot with no files cannot be observed, which is what makes an unbuilt
// application ineligible for acceptance.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const HEX64 = /^[0-9a-f]{64}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

const DEFAULT_MAX_AGE_MS = 3600000;
const CLOCK_SKEW_MS = 60000;

// Each mechanism may only observe the dimensions it actually measures. A record
// claiming a dimension outside its mechanism's scope is refused, so a caller
// cannot re-point a dimension at a friendlier producer.
const MECHANISMS = Object.freeze({
  'design-quality': Object.freeze({
    kind: 'tool',
    dimensions: Object.freeze(['visual', 'frontend', 'accessibility'])
  }),
  'backend-quality': Object.freeze({
    kind: 'tool',
    dimensions: Object.freeze(['backend', 'architecture', 'security', 'performance', 'testing'])
  }),
  'functional-verification': Object.freeze({
    kind: 'tool',
    dimensions: Object.freeze(['functional'])
  }),
  'browser-render': Object.freeze({
    kind: 'browser',
    dimensions: Object.freeze(['visual', 'accessibility'])
  })
});

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function digestOf(record) {
  return sha256(canonical({
    runId: record.runId,
    mechanism: record.mechanism,
    snapshotSha256: record.snapshotSha256,
    observations: record.observations,
    criteria: record.criteria,
    producedAt: record.producedAt
  }));
}

function equalHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (!HEX64.test(a) || !HEX64.test(b)) return false;
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  if (x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}

// The snapshot is the artifact the mechanism actually observed. Its digest is
// recomputed here from the bytes on disk, never taken from the caller.
function snapshotDigest(root, { maxFiles = 20000 } = {}) {
  if (typeof root !== 'string' || root.length === 0) {
    return deny('SNAPSHOT_REQUIRED', 'a snapshot root is required');
  }
  let entries;
  try {
    entries = fs.readdirSync(root, { recursive: true, withFileTypes: true });
  } catch {
    return deny('SNAPSHOT_UNREADABLE', root);
  }
  const files = [];
  for (const entry of entries) {
    if (!entry || typeof entry.isFile !== 'function' || !entry.isFile()) continue;
    const full = path.join(entry.parentPath || entry.path || root, entry.name);
    const rel = path.relative(root, full).split(path.sep).join('/');
    files.push({ rel, full });
  }
  if (files.length === 0) {
    return deny('SNAPSHOT_EMPTY', 'a snapshot with no files cannot be observed');
  }
  if (files.length > maxFiles) {
    return deny('SNAPSHOT_TOO_LARGE', `${files.length} files exceeds ${maxFiles}`);
  }
  files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const lines = [];
  for (const f of files) {
    let bytes;
    try {
      bytes = fs.readFileSync(f.full);
    } catch {
      return deny('SNAPSHOT_UNREADABLE', f.rel);
    }
    lines.push(`${f.rel}\u0000${crypto.createHash('sha256').update(bytes).digest('hex')}\n`);
  }
  return {
    ok: true,
    code: 'SNAPSHOT_DIGESTED',
    detail: null,
    sha256: sha256(lines.join('')),
    files: files.length
  };
}

function validateObservations(mechanism, observations) {
  const allowed = MECHANISMS[mechanism].dimensions;
  if (!observations || typeof observations !== 'object' || Array.isArray(observations)) {
    return 'OBSERVATION_SHAPE';
  }
  const names = Object.keys(observations);
  if (names.length === 0) return 'OBSERVATION_EMPTY';
  for (const name of names) {
    if (!allowed.includes(name)) return 'OBSERVATION_MECHANISM_SCOPE';
    const o = observations[name];
    if (!o || typeof o !== 'object') return 'OBSERVATION_SHAPE';
    const met = o.criteriaMet;
    const total = o.criteriaTotal;
    if (!Number.isInteger(met) || !Number.isInteger(total)) return 'OBSERVATION_SHAPE';
    if (met < 0 || total <= 0 || met > total) return 'OBSERVATION_SHAPE';
  }
  return null;
}

function validateCriteria(criteria) {
  if (!Array.isArray(criteria) || criteria.length === 0) return 'OBSERVATION_CRITERIA';
  for (const c of criteria) {
    if (typeof c !== 'string' || c.length === 0) return 'OBSERVATION_CRITERIA';
  }
  return null;
}

function createObservationRecord({ runId, mechanism, snapshotSha256, observations, criteria, producedAt } = {}) {
  if (typeof runId !== 'string' || runId.length === 0) return deny('OBSERVATION_RUN_REQUIRED');
  if (typeof mechanism !== 'string' || !MECHANISMS[mechanism]) return deny('OBSERVATION_MECHANISM_UNKNOWN');
  if (typeof snapshotSha256 !== 'string' || !HEX64.test(snapshotSha256)) return deny('OBSERVATION_SNAPSHOT_REQUIRED');
  const obsCode = validateObservations(mechanism, observations);
  if (obsCode) return deny(obsCode);
  const critCode = validateCriteria(criteria);
  if (critCode) return deny(critCode);
  if (typeof producedAt !== 'string' || !ISO_UTC.test(producedAt)) return deny('OBSERVATION_TIMESTAMP');

  const record = {
    runId,
    mechanism,
    snapshotSha256,
    observations: JSON.parse(JSON.stringify(observations)),
    criteria: [...criteria],
    producedAt
  };
  return { ok: true, code: 'OBSERVATION_RECORDED', detail: null, record: Object.freeze({ ...record, digest: digestOf(record) }) };
}

function verifyObservationRecord(record, { runId, snapshotSha256, nowMs = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS } = {}) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return deny('OBSERVATION_MALFORMED');
  if (typeof record.mechanism !== 'string' || !MECHANISMS[record.mechanism]) return deny('OBSERVATION_MECHANISM_UNKNOWN');
  if (typeof record.digest !== 'string' || !HEX64.test(record.digest)) return deny('OBSERVATION_DIGEST');
  if (!equalHex(digestOf(record), record.digest)) return deny('OBSERVATION_DIGEST_MISMATCH');
  if (typeof runId !== 'string' || record.runId !== runId) return deny('OBSERVATION_RUN_MISMATCH');
  if (typeof snapshotSha256 !== 'string' || !equalHex(record.snapshotSha256, snapshotSha256)) {
    return deny('OBSERVATION_SNAPSHOT_MISMATCH');
  }
  const obsCode = validateObservations(record.mechanism, record.observations);
  if (obsCode) return deny(obsCode);
  const critCode = validateCriteria(record.criteria);
  if (critCode) return deny(critCode);
  if (typeof record.producedAt !== 'string' || !ISO_UTC.test(record.producedAt)) return deny('OBSERVATION_TIMESTAMP');
  const produced = Date.parse(record.producedAt);
  if (!Number.isFinite(produced)) return deny('OBSERVATION_TIMESTAMP');
  if (!Number.isSafeInteger(nowMs)) return deny('OBSERVATION_TIMESTAMP');
  if (produced - nowMs > CLOCK_SKEW_MS) return deny('OBSERVATION_FROM_FUTURE');
  if (nowMs - produced > maxAgeMs) return deny('OBSERVATION_STALE');
  return {
    ok: true,
    code: 'OBSERVATION_VERIFIED',
    detail: null,
    mechanism: record.mechanism,
    digest: record.digest,
    dimensions: Object.keys(record.observations)
  };
}

// A dimension is credited only from a verified record produced by a mechanism
// authorized for it. The counted values come from the record, never from the
// caller's dimension object, so an inflated caller total earns nothing.
function gateDimensions(dimensions, records, { runId, snapshotSha256, nowMs = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS } = {}) {
  const list = Array.isArray(records) ? records : [];
  const verified = [];
  const rejected = [];
  for (const record of list) {
    const verdict = verifyObservationRecord(record, { runId, snapshotSha256, nowMs, maxAgeMs });
    if (verdict.ok) verified.push(record);
    else rejected.push({ digest: record && record.digest ? record.digest : null, code: verdict.code });
  }

  const gated = {};
  const unverified = [];
  for (const name of Object.keys(dimensions || {})) {
    const dim = dimensions[name] || {};
    let credited = null;
    for (const record of verified) {
      const scope = MECHANISMS[record.mechanism].dimensions;
      if (!scope.includes(name)) continue;
      const o = record.observations[name];
      if (!o) continue;
      credited = { met: o.criteriaMet, total: o.criteriaTotal, mechanism: record.mechanism, digest: record.digest };
      break;
    }
    if (!credited) unverified.push(name);
    gated[name] = {
      criteriaMet: credited ? credited.met : 0,
      criteriaTotal: credited ? credited.total : Number(dim.criteriaTotal) || 0,
      measured: Boolean(credited),
      mechanism: credited ? credited.mechanism : null,
      digest: credited ? credited.digest : null,
      code: credited ? 'OBSERVATION_TRUSTED' : 'OBSERVATION_UNTRUSTED'
    };
  }
  return {
    dimensions: gated,
    unverified: unverified.sort(),
    ok: unverified.length === 0,
    verified: verified.map((r) => r.digest),
    rejected
  };
}

function reviewDigestOf(att) {
  return sha256(canonical({
    runId: att.runId,
    snapshotSha256: att.snapshotSha256,
    reviewerIdentityHash: att.reviewerIdentityHash,
    reviewerRole: att.reviewerRole,
    decision: att.decision,
    producedAt: att.producedAt
  }));
}

function createReviewAttestation({ runId, snapshotSha256, reviewerIdentityHash, reviewerRole, decision, producedAt } = {}) {
  if (typeof runId !== 'string' || runId.length === 0) return deny('REVIEW_RUN_REQUIRED');
  if (typeof snapshotSha256 !== 'string' || !HEX64.test(snapshotSha256)) return deny('REVIEW_SNAPSHOT_REQUIRED');
  if (typeof reviewerIdentityHash !== 'string' || !HEX64.test(reviewerIdentityHash)) return deny('REVIEW_IDENTITY_REQUIRED');
  if (reviewerRole !== 'Reviewer') return deny('REVIEW_ROLE');
  if (decision !== 'ACCEPT') return deny('REVIEW_DECISION');
  if (typeof producedAt !== 'string' || !ISO_UTC.test(producedAt)) return deny('REVIEW_TIMESTAMP');
  const att = { runId, snapshotSha256, reviewerIdentityHash, reviewerRole, decision, producedAt };
  return { ok: true, code: 'REVIEW_ATTESTED', detail: null, attestation: Object.freeze({ ...att, digest: reviewDigestOf(att) }) };
}

function verifyReviewAttestation(att, { runId, snapshotSha256, producerIdentityHash, nowMs = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS } = {}) {
  if (!att || typeof att !== 'object' || Array.isArray(att)) return deny('REVIEW_MALFORMED');
  if (typeof att.digest !== 'string' || !HEX64.test(att.digest)) return deny('REVIEW_DIGEST');
  if (!equalHex(reviewDigestOf(att), att.digest)) return deny('REVIEW_DIGEST_MISMATCH');
  if (typeof runId !== 'string' || att.runId !== runId) return deny('REVIEW_RUN_MISMATCH');
  if (typeof snapshotSha256 !== 'string' || !equalHex(att.snapshotSha256, snapshotSha256)) {
    return deny('REVIEW_SNAPSHOT_MISMATCH');
  }
  if (att.reviewerRole !== 'Reviewer') return deny('REVIEW_ROLE');
  if (att.decision !== 'ACCEPT') return deny('REVIEW_DECISION');
  if (typeof att.reviewerIdentityHash !== 'string' || !HEX64.test(att.reviewerIdentityHash)) return deny('REVIEW_IDENTITY');
  if (typeof producerIdentityHash === 'string' && att.reviewerIdentityHash === producerIdentityHash) {
    return deny('REVIEW_SELF_ATTESTED');
  }
  if (typeof att.producedAt !== 'string' || !ISO_UTC.test(att.producedAt)) return deny('REVIEW_TIMESTAMP');
  const produced = Date.parse(att.producedAt);
  if (!Number.isFinite(produced)) return deny('REVIEW_TIMESTAMP');
  if (!Number.isSafeInteger(nowMs)) return deny('REVIEW_TIMESTAMP');
  if (produced - nowMs > CLOCK_SKEW_MS) return deny('REVIEW_FROM_FUTURE');
  if (nowMs - produced > maxAgeMs) return deny('REVIEW_STALE');
  return { ok: true, code: 'REVIEW_VERIFIED', detail: null, reviewerIdentityHash: att.reviewerIdentityHash, digest: att.digest };
}

module.exports = {
  MECHANISMS,
  DEFAULT_MAX_AGE_MS,
  canonical,
  snapshotDigest,
  createObservationRecord,
  verifyObservationRecord,
  gateDimensions,
  createReviewAttestation,
  verifyReviewAttestation
};
