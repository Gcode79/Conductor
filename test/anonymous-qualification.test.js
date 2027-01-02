'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const q = require('../src/harness/anonymous-qualification');
const replay = require('../scripts/iso/replay-qualification');
const transport = require('../src/harness/kilo-provider-transport');
const root = path.resolve(__dirname, '..');

function reply(call = { id: 'test1', type: 'function', function: { name: 'write', arguments: '{"filePath":"C:\\\\kilo-work\\\\proof.txt","content":"OK"}' } }) {
  const message = call ? { role: 'assistant', content: null, tool_calls: [call] } : { role: 'assistant', content: 'DONE' };
  return { status: 200, body: JSON.stringify({ model: transport.ANONYMOUS_PROVIDER_MODEL,
    usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5, cost: 0 },
    choices: [{ message, finish_reason: call ? 'tool_calls' : 'stop' }] }) };
}

describe('anonymous qualification offline only', () => {
  it('pins both policy sources and the original request and accounts for cache age', () => {
    const end = Date.parse('2026-12-24T16:09:05Z');
    const e = q.inspectEvidence(end - 1);
    assert.equal(e.fresh && e.nonbilling && e.anonymousOnly, true);
    assert.equal(e.status, 'UNAPPROVED');
    assert.equal(e.cacheAgeSeconds, 53);
    assert.equal(e.retrievedAt, '2026-12-24T10:09:58Z');
    assert.equal(q.inspectEvidence(end).fresh, false);
    assert.equal(q.inspectEvidence(Date.parse(e.retrievedAt)).fresh, false);
    assert.deepEqual(e.pricing, { prompt: '0', completion: '0' });
    for (const key of ['request', 'internal_reasoning', 'input_cache_read', 'input_cache_write']) assert.ok(e.unknown.includes(key));
    assert.equal(e.quotaState, 'UNKNOWN');
    assert.equal(e.paidFallback, 'UNKNOWN');
  });

  it('refuses substitution of any pinned evidence including the source and original timestamp', () => {
    for (const target of Object.keys(q.inspectEvidence().pins)) {
      assert.throws(() => q.inspectEvidence(Date.now(), name => name === target ? Buffer.from('{}') : fs.readFileSync(path.join(root, name))), /INTEGRITY/);
    }
  });

  it('refuses native dispatch without an eligible route', async () => {
    const req = q.initialRequest();
    // Deterministic clock inside the shipped financial-control evidence
    // freshness window, derived from the shipped document itself via the
    // registry binding (A21: pinning absolute dates broke on refresh).
    const registry0 = require('../src/harness/qualification-route-registry');
    const regDoc = JSON.parse(fs.readFileSync(registry0.REGISTRY_PATH, 'utf8'));
    const finDoc = JSON.parse(fs.readFileSync(path.join(root, regDoc.routes[0].financialControl.evidenceArtifact), 'utf8'));
    const freshNow = Date.parse(finDoc.retrievedAt) + 300000;
    assert.equal(q.preflight(req, { nowMs: freshNow }).code, 'FINANCIAL_CONTROL_ESTABLISHED');
    const registry = require('../src/harness/qualification-route-registry');
    const loaded = registry.loadQualificationRegistry();
    assert.equal(registry.assertProductionIneligible({ routes: loaded.routes }).ok, true);
    const tampered = { ...req, max_tokens: 4096 };
    assert.equal(q.preflight(tampered, { nowMs: freshNow }).code, 'PAYLOAD');
    const result = await transport.dispatchAnonymous({ req: tampered });
    assert.equal(result.outcome, transport.OUTCOME.DENIED);
    assert.equal(result.providerContacted, false);
  });

  it('starts with no tool history and exposes a single constrained capability', () => {
    const req = q.initialRequest();
    assert.deepEqual(req.messages.map(m => m.role), ['system', 'user']);
    assert.deepEqual(req.tools.map(t => t.function.name), ['write']);
    const params = req.tools[0].function.parameters;
    assert.equal(params.additionalProperties, false);
    assert.deepEqual(params.properties.filePath.enum, ['C:\\kilo-work\\proof.txt']);
    assert.deepEqual(params.properties.content.enum, ['OK']);
  });

  it('rejects early completion, additional calls, wrong content, other paths and duplicate keys', () => {
    assert.throws(() => replay([reply(null)]), /UNEXPECTED_REPLY/);
    const r = reply();
    const data = JSON.parse(r.body);
    const calls = data.choices[0].message.tool_calls;
    calls.push(calls[0]);
    assert.throws(() => replay([{ status: 200, body: JSON.stringify(data) }]), /ONE_CALL_REQUIRED/);
    for (const args of ['{"path":"../proof.txt","content":"OK"}', '{"path":"proof.txt","content":"OK "}',
      '{"path":"proof.txt","content":"OK","more":1}', '{"path":"x","path":"proof.txt","content":"OK"}']) {
      assert.throws(() => replay([reply({ ...calls[0], function: { name: 'write', arguments: args } })]), /INVALID_TOOL/);
    }
    assert.throws(() => replay([{ ...r, body: r.body.replace('write', 'read_file') }]), /INVALID_TOOL/);
  });

  it('stops on quota, missing usage or cost, nested charges and paid model substitution', () => {
    const r = reply();
    assert.throws(() => replay([{ ...r, status: 429 }]), /RATE_LIMITED/);
    for (const body of [r.body.replace('"usage"', '"missing"'), r.body.replace('"cost":0', '"cost":1'),
      r.body.replace('"cost":0', '"cost":0,"details":{"cache_cost":1}'), r.body.replace('"cost":0', '"cost":null'),
      r.body.replace('"cost":0', '"quota_exhausted":true,"cost":0'), r.body.replace(':free', '')]) {
      assert.throws(() => replay([{ ...r, body }]), /FAILED|ACCOUNTING|AMBIGUITY/);
    }
  });

  it('enforces the hard caps and consumes a slot before each exchange', () => {
    for (const limits of [{ maxCalls: 6 }, { deadlineMs: 120001 }, { maxCalls: 1 }]) {
      assert.throws(() => replay([reply(), reply(null)], limits), /LIMIT/);
    }
  });

  it('never accepts a simulated tool result instead of a file', () => {
    assert.throws(() => q.replayOffline([reply(), reply(null)], () => ({ written: true })), /ENOENT/);
  });

  it('refuses to treat input/output metadata as eligibility', () => {
    const e = q.inspectEvidence();
    const verdict = transport.evaluateAnonymousPricingEvidence({ source: e.source, retrievedAt: e.retrievedAt,
      maxAgeMs: e.maxAgeMs, models: [{ routeId: e.route, providerModelId: e.model, inputPricePerMillion: 0, outputPricePerMillion: 0 }]
    }, { nowMs: Date.parse(e.completedAt) });
    assert.equal(verdict.eligible, false);
    assert.equal(verdict.scope, 'INPUT_OUTPUT_ONLY');
  });

  it('rejects even same-length proof corruption', () => {
    const dir = fs.mkdtempSync(path.join(root, 'proof-test-'));
    const file = path.join(dir, 'proof.txt');
    try {
      fs.writeFileSync(file, 'NO', { flag: 'wx' });
      assert.throws(() => q.verifyProof(dir), /PROOF_CONTENT/);
    } finally {
      fs.unlinkSync(file);
      fs.rmdirSync(dir);
    }
  });

  it('executes an isolated real write, verifies it before constructing follow-up, never qualifies fixtures', () => {
    const run = replay([reply(), reply(null)]);
    assert.equal(run.qualified, false);
    assert.equal(run.providerContacted, false);
    assert.equal(run.requests.length, 2);
    const last = run.requests[1];
    assert.equal(last.tools, undefined);
    assert.deepEqual(last.messages.map(m => m.role), ['system', 'user', 'assistant', 'tool']);
    assert.equal(last.messages[3].tool_call_id, 'test1');
    assert.deepEqual(JSON.parse(last.messages[3].content), { path: 'proof.txt', bytes: 2, sha256: '565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3' });
    assert.equal(run.final.content, 'DONE');
    assert.throws(() => replay([reply(), reply()]), /UNEXPECTED_REPLY/);
  });
});
