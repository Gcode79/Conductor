'use strict';

// Credential loading and secret redaction for the Kilo provider
// transport. Extracted from kilo-provider-transport.js (formal
// review F-02, 2026-12-29); behavior verbatim — fail-closed, no
// default path, OAuth refused, tokens never logged/serialized.

const fs = require('node:fs');

// Reads the bearer token at call time from an explicitly supplied credential
// file. Returns the token to the caller only; it is never logged and never
// serialised into any artifact.
//
// Fail closed: there is no default path to Kilo's or any other tool's auth
// store, and no credential is invented or provisioned here. Only a top-level
// entry explicitly named "kilo" is considered, its type must be "api" (an
// OAuth entry is never accepted), and an expiry, when present, must be in the
// future. No documented sanctioned Kilo credential interface exists, so LIVE
// without an explicitly supplied fixture path returns CREDENTIAL_UNAVAILABLE.
function loadCredential(authPath, nowMs) {
  if (typeof authPath !== 'string' || authPath.trim().length === 0) {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'no credential path supplied' };
  }
  let raw;
  try {
    raw = fs.readFileSync(authPath, 'utf8');
  } catch (e) {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: `credential store unreadable: ${e.code || 'error'}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'credential store is not JSON' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'credential store is not an object' };
  }
  const entry = parsed.kilo;
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'no Kilo credential entry' };
  }
  const type = typeof entry.type === 'string' ? entry.type.trim().toLowerCase() : '';
  if (type === 'oauth') {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'oauth credential refused' };
  }
  if (type !== 'api') {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'unsupported Kilo credential type' };
  }
  const token = typeof entry.key === 'string' ? entry.key : null;
  if (!token || token.length < 16) {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'no usable Kilo API key' };
  }
  if (entry.expires !== undefined && entry.expires !== null) {
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    if (typeof entry.expires !== 'number' || !Number.isFinite(entry.expires) || entry.expires <= now) {
      return { ok: false, code: 'CREDENTIAL_EXPIRED', detail: 'Kilo credential expired' };
    }
  }
  return { ok: true, token };
}

// Redacts anything that looks like a bearer token from a string before it can
// reach a log, an audit line or a response artifact.
function redact(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer <redacted>')
    .replace(/\beyJ[A-Za-z0-9._~+/=-]{16,}/g, '<redacted-jwt>')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, '<redacted>')
    .replace(/\b(?:ghp_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|AKIA[0-9A-Z]{16})\b/g, '<redacted>')
    .replace(/((?:api[_-]?key|access[_-]?token|authorization)\s*[:=]\s*)[^\s,;]+/gi, '$1<redacted>');
}

module.exports = { loadCredential, redact };
