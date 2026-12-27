'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const parent = path.join(__dirname, '..', 'evidence', 'reconciliation');

async function fixture(t, ids = async () => ({ data: ['read', 'edit'] })) {
  const { default: witness } = await import('../scripts/qualification/kilo-catalog-witness.mjs');
  const fixtureId = 'test-' + crypto.randomUUID();
  const base = path.join(parent, 'kilo-native-' + fixtureId);
  const workspace = path.join(base, 'workspace');
  fs.mkdirSync(workspace, { recursive: true });
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const old = process.env.CONDUCTOR_NATIVE_WITNESS;
  process.env.CONDUCTOR_NATIVE_WITNESS = '1';
  t.after(() => {
    if (old === undefined) delete process.env.CONDUCTOR_NATIVE_WITNESS;
    else process.env.CONDUCTOR_NATIVE_WITNESS = old;
  });
  const input = { directory: workspace, worktree: workspace, serverUrl: new URL('http://127.0.0.1:12345/'),
    client: { tool: { ids } } };
  const options = { fixtureId, phase: 'baseline' };
  return { witness, input, options, base, output: path.join(base, 'witness-baseline.json') };
}

test('fixture-only witness refuses missing opt-in, unreviewed options, other roots and remote client URL', async t => {
  const { witness, input, options, output } = await fixture(t);
  delete process.env.CONDUCTOR_NATIVE_WITNESS;
  await assert.rejects(witness.server(input, options), /WITNESS_MODE_REQUIRED/);
  process.env.CONDUCTOR_NATIVE_WITNESS = '1';
  await assert.rejects(witness.server(input, { ...options, arbitrary: true }), /WITNESS_OPTIONS_REFUSED/);
  await assert.rejects(witness.server(input, { ...options, fixtureId: '../outside' }), /WITNESS_OPTIONS_REFUSED/);
  await assert.rejects(witness.server({ ...input, worktree: path.dirname(input.worktree) }, options), /WITNESS_FIXTURE_IDENTITY_REFUSED/);
  await assert.rejects(witness.server({ ...input, serverUrl: new URL('https://example.invalid/') }, options), /WITNESS_LOCAL_HOST_REQUIRED/);
  assert.equal(fs.existsSync(output), false);
});

test('witness uses only actual client-shaped tool IDs once after empty session creation', async t => {
  let calls = 0;
  const { witness, input, options, output } = await fixture(t, async (query, opts) => {
    calls++;
    assert.equal(query.directory, input.directory);
    assert.equal(opts.throwOnError, true);
    assert.ok(opts.signal instanceof AbortSignal);
    return { data: ['edit', 'read'] };
  });
  const hooks = await witness.server(input, options);
  assert.equal(calls, 0);
  assert.deepEqual(Object.keys(hooks), ['event', 'dispose']);
  await hooks.event({ event: { type: 'session.updated' } });
  assert.equal(calls, 0);
  await hooks.event({ event: { type: 'session.created' } });
  await hooks.event({ event: { type: 'session.created' } });
  assert.equal(calls, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(output, 'utf8')),
    { phase: 'baseline', code: 'WITNESS_CATALOG_CAPTURED', ids: ['edit', 'read'] });
  await hooks.dispose();
  await assert.rejects(witness.server(input, options), /WITNESS_OUTPUT_EXISTS/);
});

test('malformed catalog writes only a fixed refusal code', async t => {
  const { witness, input, options, output } = await fixture(t, async () => ({ data: ['read', 'read'] }));
  const hooks = await witness.server(input, options);
  assert.equal((await hooks.event({ event: { type: 'session.created' } })).code, 'WITNESS_CATALOG_INVALID');
  assert.deepEqual(JSON.parse(fs.readFileSync(output, 'utf8')), { phase: 'baseline', code: 'WITNESS_CATALOG_INVALID' });
  await hooks.dispose();
});

test('dispose aborts pending client request without writing after disposal', async t => {
  let signal;
  const { witness, input, options, output } = await fixture(t, (_query, opts) => {
    signal = opts.signal;
    return new Promise(() => {});
  });
  const hooks = await witness.server(input, options);
  const run = hooks.event({ event: { type: 'session.created' } });
  await hooks.dispose();
  assert.equal(signal.aborted, true);
  assert.equal((await run).code, 'WITNESS_DISPOSED');
  assert.equal(fs.existsSync(output), false);
});

test('rejected host client does not expose arbitrary error contents', async t => {
  const { witness, input, options, output } = await fixture(t, async () => {
    throw new Error('untrusted-fixture-error');
  });
  const hooks = await witness.server(input, options);
  assert.equal((await hooks.event({ event: { type: 'session.created' } })).code, 'WITNESS_CATALOG_UNAVAILABLE');
  assert.deepEqual(JSON.parse(fs.readFileSync(output, 'utf8')), { phase: 'baseline', code: 'WITNESS_CATALOG_UNAVAILABLE' });
  await hooks.dispose();
});
