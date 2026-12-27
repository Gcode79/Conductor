'use strict';

// Offline contract tests against the dependency-free server export, not a native Kilo load.
const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyIntent } = require('../src/core/intent');
const { matchCapabilities } = require('../src/core/capability');
const { planSteps } = require('../src/core/runtime');
const { previewObjective, pluginStatus } = require('../src/integrations/plugin-preview');

test('preview uses the existing core planner and does not dispatch', () => {
  const objective = 'implement a small parser function';
  const result = previewObjective({ objective });
  const expected = planSteps({ classification: classifyIntent({ text: objective }),
    capabilities: matchCapabilities({ text: objective }).selected });
  assert.equal(result.ok, true);
  assert.deepEqual(result.steps.map(({ professional, ...step }) => step), expected);
  assert.equal(result.execution, 'DISABLED');
  assert.equal(result.dispatches, 0);
  assert.equal(result.providerContact, 'NO');
  assert.equal(result.acceptance, 'NOT_EVALUATED');
  assert.equal(result.steps.find(s => s.role === 'Builder').professional.roleId, 'principal-backend-engineer');
  assert.equal(result.steps.find(s => s.role === 'Builder').professional.sopId, 'SOP-BACKEND-001');
});

test('preview distinguishes specialized assignments without fixed model bindings', () => {
  const frontend = previewObjective({ objective: 'implement react frontend components' });
  const backend = previewObjective({ objective: 'implement backend API service' });
  assert.equal(frontend.steps.find(s => s.role === 'Builder').professional.roleId, 'lead-frontend-engineer');
  assert.equal(backend.steps.find(s => s.role === 'Builder').professional.roleId, 'principal-backend-engineer');
  assert.equal(frontend.steps.find(s => s.role === 'Builder').professional.model, 'NOT_SELECTED');
});

test('unsupported request parameters cannot supply operational authority', () => {
  for (const key of ['transport', 'authorization', 'model', 'provider', 'policy', 'workspace', 'allowSynthetic', 'operatorKeyPath']) {
    const r = previewObjective({ objective: 'implement a parser', [key]: 'caller supplied' });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'PLUGIN_REQUEST_FIELD_REFUSED');
    assert.equal(r.dispatches, 0);
  }
});

test('empty, oversized, non-string, inherited and destructive inputs refuse', () => {
  for (const r of [null, [], {}, { objective: ' ' }, { objective: 42 }, { objective: 'a'.repeat(16385) },
    Object.create({ objective: 'implement a parser' }), { objective: 'wipe the database' }]) {
    const answer = previewObjective(r);
    assert.equal(answer.ok, false);
    assert.equal(answer.dispatches, 0);
    assert.equal(answer.providerContact, 'NO');
  }
});

test('preview does not echo or persist objective text and is deterministic', () => {
  const request = { objective: 'implement parser rare-objective-marker-9d13' };
  const a = previewObjective(request);
  const b = previewObjective(request);
  assert.deepEqual(a, b);
  assert.match(a.objectiveDigest, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(a).includes('rare-objective-marker-9d13'), false);
});

test('plugin status distinguishes offline preview from operational acceptance', () => {
  const status = pluginStatus();
  assert.equal(status.execution, 'DISABLED');
  assert.equal(status.nativeHostQualification, 'NOT_VERIFIED');
  assert.equal(status.acceptance, 'NOT_EVALUATED');
  assert.equal(status.zeroCostCeilingUsd, 0);
});

test('native-shaped hooks expose only namespaced explicit offline tools', async () => {
  const { createHooks } = await import('../plugins/kilo/hooks.js');
  const hooks = createHooks();
  assert.deepEqual(Object.keys(hooks), ['dispose', 'tool']);
  assert.deepEqual(Object.keys(hooks.tool), ['conductor_status', 'conductor_preview', 'conductor_rehearse']);
  const status = JSON.parse(await hooks.tool.conductor_status.execute({}));
  const preview = JSON.parse(await hooks.tool.conductor_preview.execute({ objective: 'implement a parser' }));
  assert.equal(status.execution, 'DISABLED');
  assert.equal(preview.ok, true);
  assert.equal(preview.dispatches, 0);
  assert.equal(JSON.parse(await hooks.tool.conductor_status.execute({ live: true })).ok, false);
});

test('native entry point declares only server hook and no automatic installation', async () => {
  const { default: entry } = await import('../plugins/kilo/conductor.js');
  assert.equal(entry.id, 'conductor');
  assert.equal(typeof entry.server, 'function');
  assert.deepEqual(Object.keys(entry), ['id', 'server']);
  // Start the actual entry without a host SDK or context dependency. A native
  // host registration/validation test remains separate.
  const context = new Proxy({}, { get() { throw new Error('unexpected host access'); } });
  const hooks = await entry.server(context);
  assert.deepEqual(hooks.tool.conductor_status.args, {});
  for (const name of ['conductor_preview', 'conductor_rehearse']) {
    const definition = hooks.tool[name];
    assert.deepEqual(Object.keys(definition).sort(), ['args', 'description', 'execute']);
    assert.deepEqual(Object.keys(definition.args), ['objective']);
    const field = definition.args.objective;
    assert.equal(field.type, 'string');
    assert.equal(typeof field.description, 'string');
    assert.equal('_zod' in field, false);
    assert.deepEqual(JSON.parse(JSON.stringify(definition.args)), definition.args);
  }
  assert.equal(JSON.parse(await hooks.tool.conductor_status.execute({})).execution, 'DISABLED');
  assert.equal(JSON.parse(await hooks.tool.conductor_preview.execute({ objective: 'implement parser' })).ok, true);
  await hooks.dispose();
});

test('disposing the native-shaped hook instance closes all tools, and is idempotent', async () => {
  const { createHooks } = await import('../plugins/kilo/hooks.js');
  const first = createHooks();
  const second = createHooks();
  await first.dispose();
  await first.dispose();
  for (const [name, definition] of Object.entries(first.tool)) {
    const args = name === 'conductor_status' ? {} : { objective: 'implement a parser' };
    const result = JSON.parse(await definition.execute(args, {}));
    assert.equal(result.code, 'PLUGIN_DISPOSED');
    assert.equal(result.ok, false);
    assert.equal(result.dispatches, 0);
    assert.equal(result.execution, 'DISABLED');
  }
  assert.equal(JSON.parse(await second.tool.conductor_preview.execute({ objective: 'implement a parser' })).ok, true);
  await second.dispose();
});

test('plain JSON Schema tools enforce input contracts without host schema validation', async () => {
  const { default: entry } = await import('../plugins/kilo/conductor.js');
  const hooks = await entry.server();
  const accessor = {};
  Object.defineProperty(accessor, 'objective', { get() { throw new Error('unexpected getter'); } });
  for (const args of [null, [], {}, { objective: 42 }, { objective: ' ' },
    { objective: 'é'.repeat(8193) }, { objective: 'implement parser', model: 'paid' }, accessor,
    Object.create({ objective: 'implement parser' })]) {
    const result = JSON.parse(await hooks.tool.conductor_preview.execute(args));
    assert.equal(result.ok, false);
    assert.equal(result.dispatches, 0);
    assert.equal(result.providerContact, 'NO');
  }
  for (const args of [null, [], { enabled: true }, { [Symbol('unexpected')]: true }]) {
    const result = JSON.parse(await hooks.tool.conductor_status.execute(args));
    assert.equal(result.code, 'PLUGIN_REQUEST_FIELD_REFUSED');
    assert.equal(result.dispatches, 0);
  }
  await hooks.dispose();
});

test('host options are isolated per plugin instance and use only the second server argument', async () => {
  const { default: entry } = await import('../plugins/kilo/conductor.js');
  const globalConfig = Object.freeze({ enabled: false, mode: 'operational', provider: 'fixture' });
  const context = Object.freeze({ config: globalConfig });
  const options = { enabled: false, maxDispatches: 3 };
  const disabled = await entry.server(context, options);
  options.enabled = true; // cannot re-enable the existing instance
  const enabled = await entry.server(context);
  const d = JSON.parse(await disabled.tool.conductor_status.execute({}));
  assert.equal(d.pluginOptions.enabled, false);
  assert.equal(d.pluginOptions.maxSimulatedDispatches, 3);
  assert.equal(d.execution, 'DISABLED');
  assert.equal(JSON.parse(await disabled.tool.conductor_preview.execute({ objective: 'implement parser' })).code, 'PLUGIN_DISABLED');
  assert.equal(JSON.parse(await disabled.tool.conductor_rehearse.execute({ objective: 'implement parser' })).code, 'PLUGIN_DISABLED');
  const e = JSON.parse(await enabled.tool.conductor_status.execute({}));
  assert.equal(e.pluginOptions.enabled, true);
  assert.equal(e.pluginOptions.maxSimulatedDispatches, 12);
  assert.equal(JSON.parse(await enabled.tool.conductor_preview.execute({ objective: 'implement parser' })).ok, true);
  assert.equal(globalConfig.enabled, false);
  await disabled.dispose();
  await enabled.dispose();
});

test('operational option reports offline downgrade without any dispatch authority', async () => {
  const { default: entry } = await import('../plugins/kilo/conductor.js');
  const hooks = await entry.server(undefined, { mode: 'operational', maxDispatches: 10 });
  const status = JSON.parse(await hooks.tool.conductor_status.execute({}));
  assert.deepEqual(status.pluginOptions, { enabled: true, requestedMode: 'operational', mode: 'offline',
    maxSimulatedDispatches: 10, code: 'TRUSTED_OS_BOUNDARY_UNAVAILABLE' });
  assert.equal(status.execution, 'DISABLED');
  assert.equal(status.zeroCostCeilingUsd, 0);
  assert.equal(status.dispatches, 0);
  await hooks.dispose();
});

test('invalid and extra options disable all work and never echo option contents', async () => {
  const { default: entry } = await import('../plugins/kilo/conductor.js');
  const accessor = {};
  Object.defineProperty(accessor, 'enabled', { get() { throw new Error('getter must not execute'); } });
  for (const options of [null, [], { enabled: 'true' }, { mode: 'untrusted-marker' },
    { maxDispatches: 0 }, { maxDispatches: -1 }, { maxDispatches: 1.2 }, { maxDispatches: 13 },
    { maxDispatches: '1' }, { maxDispatches: Infinity }, { model: 'untrusted-marker' }, accessor,
    Object.create({ enabled: true }), { [Symbol('extra')]: true }]) {
    const hooks = await entry.server(undefined, options);
    for (const [name, tool] of Object.entries(hooks.tool)) {
      const args = name === 'conductor_status' ? {} : { objective: 'implement parser' };
      const text = await tool.execute(args);
      const result = JSON.parse(text);
      assert.equal(result.code, 'PLUGIN_OPTIONS_REFUSED');
      assert.equal(result.ok, false);
      assert.equal(result.execution, 'DISABLED');
      assert.equal(result.dispatches, 0);
      assert.equal(text.includes('untrusted-marker'), false);
    }
    await hooks.dispose();
  }
});
