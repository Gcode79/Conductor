'use strict';

// Offline fixtures only. No production paths, provider contact or host setup.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createReplayStore, bindingKey } = require('../src/harness/replay-store');

const FIXTURE_ROOT = path.join(__dirname, 'fixtures');
const NOW = 10000;
function fixture(options = {}) {
  fs.mkdirSync(FIXTURE_ROOT, { recursive: true });
  const dir = fs.mkdtempSync(path.join(FIXTURE_ROOT, 'tmp-replay-hardening-'));
  const storePath = path.join(dir, 'state.json');
  const store = createReplayStore({ storePath, nowMs: NOW, ...options });
  store.initialize();
  return { store, storePath };
}
function binding(nonce) {
  return { authorizationId: 'auth', runId: 'run', instanceId: 'instance', nonce };
}

test('capacity never evicts an unexpired consumed nonce', () => {
  const { store, storePath } = fixture({ maxEntries: 1 });
  assert.equal(store.consume(binding('first')), true);
  const before = fs.readFileSync(storePath, 'utf8');
  assert.throws(() => store.consume(binding('second')), { code: 'REPLAY_CAPACITY_EXHAUSTED' });
  assert.equal(fs.readFileSync(storePath, 'utf8'), before);
  assert.equal(store.consume(binding('first')), false);
});

test('replay binding fields cannot collide across NUL boundaries', () => {
  assert.notEqual(
    bindingKey({ authorizationId: 'a\0b', runId: 'c', instanceId: 'd', nonce: 'e' }),
    bindingKey({ authorizationId: 'a', runId: 'b\0c', instanceId: 'd', nonce: 'e' })
  );
});

test('malformed state refuses without silently discarding records', () => {
  const { store, storePath } = fixture();
  const bad = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  bad.entries.bad = { at: 'bogus' };
  const data = JSON.stringify(bad);
  fs.writeFileSync(storePath, data);
  assert.throws(() => store.consume(binding('fresh')), { code: 'REPLAY_STATE_CORRUPT' });
  assert.equal(fs.readFileSync(storePath, 'utf8'), data);
});

test('an aged lock cannot be stolen from another process', () => {
  const { store, storePath } = fixture();
  const lock = storePath + '.lock';
  const before = fs.readFileSync(storePath, 'utf8');
  fs.writeFileSync(lock, 'synthetic-owner', { flag: 'wx' });
  fs.utimesSync(lock, new Date(0), new Date(0));
  assert.throws(() => store.consume(binding('fresh')), { code: 'REPLAY_LOCK_RECOVERY_REQUIRED' });
  assert.equal(fs.readFileSync(lock, 'utf8'), 'synthetic-owner');
  assert.equal(fs.readFileSync(storePath, 'utf8'), before);
});

test('clock regression cannot make a pruned nonce admissible', () => {
  const { store, storePath } = fixture({ windowMs: 1000 });
  assert.equal(store.consume(binding('first')), true);
  const later = createReplayStore({ storePath, nowMs: NOW + 2000, windowMs: 1000 });
  assert.equal(later.consume(binding('second')), true);
  const before = fs.readFileSync(storePath, 'utf8');
  const rollback = createReplayStore({ storePath, nowMs: NOW, windowMs: 1000 });
  assert.throws(() => rollback.consume(binding('first')), { code: 'REPLAY_CLOCK_ROLLBACK' });
  assert.equal(fs.readFileSync(storePath, 'utf8'), before);
});

test('reopening with a shorter retention window cannot erase a live nonce', () => {
  const { store, storePath } = fixture({ windowMs: 5000 });
  assert.equal(store.consume(binding('first')), true);
  const reopened = createReplayStore({ storePath, nowMs: NOW + 2000, windowMs: 1000 });
  assert.equal(reopened.consume(binding('first')), false);
});

test('legacy state never migrates or resets implicitly', () => {
  const { store, storePath } = fixture();
  const legacy = JSON.stringify({ schema: 'conductor.replay-store/1', entries: {} });
  fs.writeFileSync(storePath, legacy);
  assert.throws(() => store.consume(binding('fresh')), { code: 'REPLAY_STATE_MIGRATION_REQUIRED' });
  assert.equal(fs.readFileSync(storePath, 'utf8'), legacy);
  assert.throws(() => store.initialize(), { code: 'REPLAY_STATE_EXISTS' });
});

test('the same authorization ID cannot bind a different grant', () => {
  const { store, storePath } = fixture();
  const grant = { digest: 'a'.repeat(64), expiresAt: NOW + 1000, maxDispatches: 2 };
  assert.equal(store.consume(binding('first'), grant), true);
  const before = fs.readFileSync(storePath, 'utf8');
  for (const altered of [
    { ...grant, digest: 'b'.repeat(64) },
    { ...grant, expiresAt: NOW + 2000 },
    { ...grant, maxDispatches: 3 }
  ]) {
    assert.throws(() => store.consume(binding('second'), altered), { code: 'AUTHORIZATION_BINDING_MISMATCH' });
    assert.equal(fs.readFileSync(storePath, 'utf8'), before);
  }
  assert.equal(store.consume(binding('second'), grant), true);
  assert.throws(() => store.consume(binding('third'), grant), { code: 'AUTHORIZATION_DISPATCH_LIMIT_REACHED' });
});

test('signed grant retention survives a shorter nonce window and reopening', () => {
  const { store, storePath } = fixture({ windowMs: 10 });
  const grant = { digest: 'a'.repeat(64), expiresAt: NOW + 1000, maxDispatches: 1 };
  assert.equal(store.consume(binding('first'), grant), true);
  const reopened = createReplayStore({ storePath, nowMs: NOW + 500, windowMs: 1 });
  assert.equal(reopened.consume(binding('first'), grant), false);
  assert.throws(() => reopened.consume(binding('second'), grant), { code: 'AUTHORIZATION_DISPATCH_LIMIT_REACHED' });
});
