'use strict';

// Durable, cross-process replay protection for controller decisions.
//
// createReplayCache() in trusted-controller.js is an in-memory Map: it dies with
// the process and cannot coordinate two consumers. This store is the
// authoritative consumption boundary instead. A decision nonce is consumed
// exactly once, atomically, against a state file that lives outside the
// workspace and outside the agent's write scope.
//
// Fail-closed contract: a missing state file, a corrupt state file, an
// unreadable or unwritable store, or a lock that cannot be taken all raise
// ReplayStoreError. The caller must refuse the run. There is no "assume empty"
// path, because that is exactly the accidental-reset hole this replaces.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const STORE_SCHEMA = 'conductor.replay-store/1';
const DEFAULT_WINDOW_MS = 5 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 4096;
const LOCK_STALE_MS = 30 * 1000;
const LOCK_RETRY_MS = 10;
const LOCK_RETRY_LIMIT = 200;

class ReplayStoreError extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail || ''}`);
    this.name = 'ReplayStoreError';
    this.code = code;
    this.detail = detail || null;
  }
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

// The consumption key binds the nonce to the exact authorization, run and
// containment instance. A nonce reused under a different binding is a distinct
// key and is therefore still refused by the decision validator, not silently
// accepted here.
function bindingKey(binding) {
  if (!binding || typeof binding !== 'object') {
    throw new ReplayStoreError('REPLAY_BINDING_INVALID', 'binding object is required');
  }
  for (const field of ['authorizationId', 'runId', 'instanceId', 'nonce']) {
    if (!isNonEmptyString(binding[field])) {
      throw new ReplayStoreError('REPLAY_BINDING_INVALID', `${field} is required`);
    }
  }
  const material = [binding.authorizationId, binding.runId, binding.instanceId, binding.nonce].join('\u0000');
  return crypto.createHash('sha256').update(material, 'utf8').digest('hex');
}

function emptyState() {
  return { schema: STORE_SCHEMA, entries: {} };
}

function readState(storePath) {
  let raw;
  try {
    raw = fs.readFileSync(storePath, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw new ReplayStoreError('REPLAY_STATE_UNAVAILABLE', `no replay state at ${storePath}`);
    }
    throw new ReplayStoreError('REPLAY_STATE_UNREADABLE', String(err && err.message));
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ReplayStoreError('REPLAY_STATE_CORRUPT', 'replay state is not valid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || parsed.schema !== STORE_SCHEMA) {
    throw new ReplayStoreError('REPLAY_STATE_CORRUPT', `replay state schema must be ${STORE_SCHEMA}`);
  }
  if (!parsed.entries || typeof parsed.entries !== 'object' || Array.isArray(parsed.entries)) {
    throw new ReplayStoreError('REPLAY_STATE_CORRUPT', 'replay state entries must be an object');
  }
  return parsed;
}

function writeStateAtomic(storePath, state) {
  const dir = path.dirname(storePath);
  const tmp = path.join(dir, `.${path.basename(storePath)}.${process.pid}.${Date.now()}.tmp`);
  const body = `${JSON.stringify(state)}\n`;
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx');
    fs.writeFileSync(fd, body, 'utf8');
    // fsync is unavailable under the Node permission model. The atomic rename
    // below is the durability guarantee; fsync only tightens it when present.
    try { fs.fsyncSync(fd); } catch { /* best effort */ }
  } catch (err) {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* ignore */ } }
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw new ReplayStoreError('REPLAY_STATE_UNWRITABLE', String(err && err.message));
  }
  try { fs.closeSync(fd); } catch { /* ignore */ }
  try {
    fs.renameSync(tmp, storePath);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw new ReplayStoreError('REPLAY_STATE_UNWRITABLE', `atomic replace failed: ${err && err.message}`);
  }
  try {
    const dfd = fs.openSync(dir, 'r');
    try { fs.fsyncSync(dfd); } finally { fs.closeSync(dfd); }
  } catch { /* directory fsync is best effort on Windows */ }
}

function acquireLock(lockPath) {
  for (let attempt = 0; attempt < LOCK_RETRY_LIMIT; attempt += 1) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      fs.writeFileSync(fd, String(process.pid), 'utf8');
      fs.closeSync(fd);
      return;
    } catch (err) {
      if (!err || err.code !== 'EEXIST') {
        throw new ReplayStoreError('REPLAY_LOCK_UNAVAILABLE', String(err && err.message));
      }
      let stale = false;
      try {
        stale = Date.now() - fs.statSync(lockPath).mtimeMs > LOCK_STALE_MS;
      } catch { stale = false; }
      if (stale) {
        try { fs.unlinkSync(lockPath); } catch { /* ignore */ }
        continue;
      }
      const until = Date.now() + LOCK_RETRY_MS;
      while (Date.now() < until) { /* bounded spin, no sleep dependency */ }
    }
  }
  throw new ReplayStoreError('REPLAY_LOCK_TIMEOUT', `could not acquire ${lockPath}`);
}

function releaseLock(lockPath) {
  try { fs.unlinkSync(lockPath); } catch { /* ignore */ }
}

function prune(state, nowMs, windowMs, maxEntries) {
  const cutoff = nowMs - windowMs;
  const kept = {};
  for (const [key, entry] of Object.entries(state.entries)) {
    if (entry && Number.isFinite(entry.at) && entry.at >= cutoff) kept[key] = entry;
  }
  const keys = Object.keys(kept);
  if (keys.length > maxEntries) {
    keys.sort((a, b) => kept[a].at - kept[b].at);
    for (const key of keys.slice(0, keys.length - maxEntries)) delete kept[key];
  }
  return { schema: STORE_SCHEMA, entries: kept };
}

function createReplayStore(options = {}) {
  const storePath = options.storePath;
  if (!isNonEmptyString(storePath)) {
    throw new ReplayStoreError('REPLAY_STORE_INVALID', 'storePath is required');
  }
  const windowMs = Number.isFinite(options.windowMs) ? options.windowMs : DEFAULT_WINDOW_MS;
  const maxEntries = Number.isFinite(options.maxEntries) ? options.maxEntries : DEFAULT_MAX_ENTRIES;
  const clock = () => (Number.isFinite(options.nowMs) ? options.nowMs : Date.now());
  const lockPath = `${storePath}.lock`;

  return {
    storePath,

    // Explicit creation only. consume() never creates state, so deleting the
    // file cannot silently reset replay protection.
    initialize() {
      const dir = path.dirname(storePath);
      fs.mkdirSync(dir, { recursive: true });
      if (fs.existsSync(storePath)) {
        throw new ReplayStoreError('REPLAY_STATE_EXISTS', `${storePath} already exists`);
      }
      writeStateAtomic(storePath, emptyState());
      return { ok: true, storePath };
    },

    // Atomic check-and-consume. Returns true when this call consumed the key,
    // false when it was already consumed. Throws on any state problem.
    consume(binding) {
      const key = bindingKey(binding);
      acquireLock(lockPath);
      try {
        const state = readState(storePath);
        const nowMs = clock();
        const next = prune(state, nowMs, windowMs, maxEntries);
        if (Object.prototype.hasOwnProperty.call(next.entries, key)) {
          return false;
        }
        next.entries[key] = {
          at: nowMs,
          runId: binding.runId,
          instanceId: binding.instanceId,
          authorizationId: binding.authorizationId
        };
        writeStateAtomic(storePath, next);
        return true;
      } finally {
        releaseLock(lockPath);
      }
    },

    has(binding) {
      const key = bindingKey(binding);
      const state = readState(storePath);
      return Object.prototype.hasOwnProperty.call(state.entries, key);
    },

    size() {
      return Object.keys(readState(storePath).entries).length;
    }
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
