'use strict';

// Durable, cross-process replay protection for the protected controller.
// This module assumes the OS-protected store and its parent directory have
// independently been established. It cannot establish that protection itself.
// No active record is evicted to make room; corruption, clock rollback, lock
// loss, or inability to persist consumption fail closed. A legacy store must
// be preserved for authorized migration, never silently reset.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const STORE_SCHEMA = 'conductor.replay-store/2';
const LEGACY_SCHEMA = 'conductor.replay-store/1';
const DEFAULT_WINDOW_MS = 5 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 4096;
const LOCK_STALE_MS = 30 * 1000;
const LOCK_RETRY_MS = 10;
const LOCK_RETRY_LIMIT = 200;
const HEX64 = /^[0-9a-f]{64}$/;
const BINDING_FIELDS = ['authorizationId', 'runId', 'instanceId', 'nonce'];

class ReplayStoreError extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail || ''}`);
    this.name = 'ReplayStoreError';
    this.code = code;
    this.detail = detail || null;
  }
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= 4096;
}

function isRecord(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isTime(v) {
  return Number.isSafeInteger(v) && v >= 0;
}

function hashTuple(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

function bindingKey(binding) {
  if (!isRecord(binding)) throw new ReplayStoreError('REPLAY_BINDING_INVALID', 'binding object is required');
  for (const field of BINDING_FIELDS) {
    if (!isNonEmptyString(binding[field])) throw new ReplayStoreError('REPLAY_BINDING_INVALID', `${field} is required`);
  }
  // Structured tuple encoding is unambiguous, including embedded delimiters.
  return hashTuple(BINDING_FIELDS.map((field) => binding[field]));
}

function authorizationKey(id) {
  return hashTuple(['authorization', id]);
}

function emptyState() {
  return { schema: STORE_SCHEMA, lastObservedAt: null, entries: {}, authorizations: {} };
}

function corrupt(detail) {
  throw new ReplayStoreError('REPLAY_STATE_CORRUPT', detail);
}

function readState(storePath) {
  let raw;
  try { raw = fs.readFileSync(storePath, 'utf8'); }
  catch (err) {
    if (err && err.code === 'ENOENT') throw new ReplayStoreError('REPLAY_STATE_UNAVAILABLE', 'replay state is missing');
    throw new ReplayStoreError('REPLAY_STATE_UNREADABLE', String(err && err.message));
  }
  let state;
  try { state = JSON.parse(raw); }
  catch { corrupt('replay state is not valid JSON'); }
  if (state && state.schema === LEGACY_SCHEMA) {
    throw new ReplayStoreError('REPLAY_STATE_MIGRATION_REQUIRED', 'preserve legacy state for authorized migration');
  }
  if (!isRecord(state) || state.schema !== STORE_SCHEMA || !isRecord(state.entries) || !isRecord(state.authorizations)
      || (state.lastObservedAt !== null && !isTime(state.lastObservedAt))) {
    corrupt('invalid replay state schema or fields');
  }

  const counts = Object.create(null);
  for (const [key, entry] of Object.entries(state.entries)) {
    if (!HEX64.test(key) || !isRecord(entry) || !isTime(entry.at) || !isTime(entry.retainUntil)
        || entry.retainUntil <= entry.at || state.lastObservedAt === null || entry.at > state.lastObservedAt
        || !['authorizationId', 'runId', 'instanceId'].every((field) => isNonEmptyString(entry[field]))
        || (entry.grantKey !== null && (typeof entry.grantKey !== 'string' || !HEX64.test(entry.grantKey)))) {
      corrupt('invalid persisted replay entry');
    }
    if (entry.grantKey !== null) {
      const grant = state.authorizations[entry.grantKey];
      if (!isRecord(grant) || entry.grantKey !== authorizationKey(entry.authorizationId)
          || entry.retainUntil !== grant.expiresAt) corrupt('replay entry has no corresponding grant');
      counts[entry.grantKey] = (counts[entry.grantKey] || 0) + 1;
    }
  }
  for (const [key, grant] of Object.entries(state.authorizations)) {
    if (!isRecord(grant) || !isNonEmptyString(grant.authorizationId) || key !== authorizationKey(grant.authorizationId)
        || typeof grant.digest !== 'string' || !HEX64.test(grant.digest)
        || !isTime(grant.expiresAt) || !Number.isSafeInteger(grant.maxDispatches) || grant.maxDispatches < 1
        || !Number.isSafeInteger(grant.consumed) || grant.consumed < 1 || grant.consumed > grant.maxDispatches
        || grant.consumed !== counts[key]) corrupt('invalid persisted authorization consumption');
  }
  return state;
}

function writeStateAtomic(storePath, state) {
  const dir = path.dirname(storePath);
  const tmp = path.join(dir, `.${path.basename(storePath)}.${crypto.randomUUID()}.tmp`);
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx');
    fs.writeFileSync(fd, `${JSON.stringify(state)}\n`, 'utf8');
    // Node permission mode prohibits fsync. Closing and atomic rename
    // protect process-restart semantics; power-loss durability is not claimed.
    // Outside permission mode a failed flush is a refusal, not success.
    if (!process.permission) fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tmp, storePath);
  } catch (err) {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* preserve refusal */ } }
    try { fs.unlinkSync(tmp); } catch { /* preserve refusal */ }
    throw new ReplayStoreError('REPLAY_STATE_UNWRITABLE', String(err && err.message));
  }
  // Directory flush is best effort (not available on every Windows filesystem).
  // Process-restart persistence is tested; power-loss durability is not claimed.
  try {
    const dfd = fs.openSync(dir, 'r');
    try { fs.fsyncSync(dfd); } finally { fs.closeSync(dfd); }
  } catch { /* host-dependent */ }
}

function acquireLock(lockPath) {
  const token = `${process.pid}:${crypto.randomUUID()}`;
  for (let attempt = 0; attempt < LOCK_RETRY_LIMIT; attempt += 1) {
    let fd;
    try {
      fd = fs.openSync(lockPath, 'wx');
      fs.writeFileSync(fd, token, 'utf8');
      fs.closeSync(fd);
      return token;
    } catch (err) {
      if (fd !== undefined) {
        try { fs.closeSync(fd); } catch { /* leave lock for authorized recovery */ }
        throw new ReplayStoreError('REPLAY_LOCK_UNAVAILABLE', 'lock creation was interrupted');
      }
      if (!err || err.code !== 'EEXIST') throw new ReplayStoreError('REPLAY_LOCK_UNAVAILABLE', String(err && err.message));
      let aged = false;
      try { aged = Date.now() - fs.statSync(lockPath).mtimeMs > LOCK_STALE_MS; }
      catch (statErr) {
        if (statErr.code !== 'ENOENT') throw new ReplayStoreError('REPLAY_LOCK_UNAVAILABLE', 'cannot inspect lock');
      }
      // An old lock is not proof its owner is dead. Never remove another
      // process's lock on elapsed time alone.
      if (aged) throw new ReplayStoreError('REPLAY_LOCK_RECOVERY_REQUIRED', 'aged lock requires authorized recovery');
      const until = Date.now() + LOCK_RETRY_MS;
      while (Date.now() < until) { /* bounded wait, no dependency */ }
    }
  }
  throw new ReplayStoreError('REPLAY_LOCK_TIMEOUT', 'lock could not be acquired');
}

function releaseLock(lockPath, token) {
  try {
    if (fs.readFileSync(lockPath, 'utf8') !== token) throw new Error('lock ownership changed');
    fs.unlinkSync(lockPath);
  } catch {
    throw new ReplayStoreError('REPLAY_LOCK_RECOVERY_REQUIRED', 'lock ownership or release could not be established');
  }
}

function prune(state, nowMs) {
  // Each entry records its retention deadline when consumed. Reopening with a
  // shorter window cannot shorten the retention of an existing entry.
  const entries = Object.fromEntries(Object.entries(state.entries).filter(([, v]) => nowMs < v.retainUntil));
  const authorizations = Object.fromEntries(Object.entries(state.authorizations).filter(([, v]) => nowMs < v.expiresAt));
  return { schema: STORE_SCHEMA, lastObservedAt: nowMs, entries, authorizations };
}

function verifiedGrant(grant, nowMs) {
  if (!isRecord(grant) || typeof grant.digest !== 'string' || !HEX64.test(grant.digest)
      || !isTime(grant.expiresAt) || grant.expiresAt <= nowMs
      || !Number.isSafeInteger(grant.maxDispatches) || grant.maxDispatches < 1) {
    throw new ReplayStoreError('AUTHORIZATION_INVALID', 'a verified, current, integral dispatch grant is required');
  }
  return grant;
}

function createReplayStore(options = {}) {
  const storePath = options.storePath;
  const windowMs = options.windowMs === undefined ? DEFAULT_WINDOW_MS : options.windowMs;
  const maxEntries = options.maxEntries === undefined ? DEFAULT_MAX_ENTRIES : options.maxEntries;
  if (!isNonEmptyString(storePath) || !Number.isSafeInteger(windowMs) || windowMs < 1
      || !Number.isSafeInteger(maxEntries) || maxEntries < 1) {
    throw new ReplayStoreError('REPLAY_STORE_INVALID', 'store path and positive bounds are required');
  }
  const clock = () => (options.nowMs === undefined ? Date.now() : options.nowMs);
  const lockPath = `${storePath}.lock`;

  return {
    storePath,
    initialize() {
      fs.mkdirSync(path.dirname(storePath), { recursive: true });
      const lock = acquireLock(lockPath);
      try {
        if (fs.existsSync(storePath)) throw new ReplayStoreError('REPLAY_STATE_EXISTS', 'existing replay state must be preserved');
        writeStateAtomic(storePath, emptyState());
        return { ok: true, storePath };
      } finally { releaseLock(lockPath, lock); }
    },

    // The caller verifies the signed grant before calling this primitive.
    // Generic nonce-only consumption remains for offline fixtures. Controller
    // issuance always supplies the independently verified signed grant.
    consume(binding, grant) {
      const key = bindingKey(binding);
      const lock = acquireLock(lockPath);
      try {
        const state = readState(storePath);
        const nowMs = clock();
        if (!isTime(nowMs) || (state.lastObservedAt !== null && nowMs < state.lastObservedAt)) {
          throw new ReplayStoreError('REPLAY_CLOCK_ROLLBACK', 'clock is invalid or behind persisted observation');
        }
        const next = prune(state, nowMs);
        if (Object.prototype.hasOwnProperty.call(next.entries, key)) return false;
        let grantKey = null;
        let retainUntil = nowMs + windowMs;
        if (grant !== undefined) {
          const authorized = verifiedGrant(grant, nowMs);
          grantKey = authorizationKey(binding.authorizationId);
          const prior = next.authorizations[grantKey];
          if (prior && (prior.digest !== authorized.digest || prior.expiresAt !== authorized.expiresAt
              || prior.maxDispatches !== authorized.maxDispatches)) {
            throw new ReplayStoreError('AUTHORIZATION_BINDING_MISMATCH', 'authorization ID already bound to another signed grant');
          }
          if (prior && prior.consumed >= prior.maxDispatches) {
            throw new ReplayStoreError('AUTHORIZATION_DISPATCH_LIMIT_REACHED', 'signed dispatch ceiling exhausted');
          }
          retainUntil = authorized.expiresAt;
          next.authorizations[grantKey] = {
            authorizationId: binding.authorizationId,
            digest: authorized.digest,
            expiresAt: authorized.expiresAt,
            maxDispatches: authorized.maxDispatches,
            consumed: (prior ? prior.consumed : 0) + 1
          };
        }
        if (!isTime(retainUntil)) throw new ReplayStoreError('REPLAY_STORE_INVALID', 'invalid retention deadline');
        if (Object.keys(next.entries).length >= maxEntries) {
          throw new ReplayStoreError('REPLAY_CAPACITY_EXHAUSTED', 'no capacity without evicting an active entry');
        }
        next.entries[key] = {
          at: nowMs, retainUntil, grantKey,
          runId: binding.runId, instanceId: binding.instanceId, authorizationId: binding.authorizationId
        };
        writeStateAtomic(storePath, next);
        return true;
      } finally { releaseLock(lockPath, lock); }
    },
    has(binding) {
      return Object.prototype.hasOwnProperty.call(readState(storePath).entries, bindingKey(binding));
    },
    size() { return Object.keys(readState(storePath).entries).length; }
  };
}

module.exports = {
  STORE_SCHEMA,
  DEFAULT_WINDOW_MS,
  DEFAULT_MAX_ENTRIES,
  ReplayStoreError,
  bindingKey,
  createReplayStore
};
