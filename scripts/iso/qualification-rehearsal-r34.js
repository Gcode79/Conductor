'use strict';

// r34 — full-path offline rehearsal of the qualification authorization chain.
//
// This exercises the REAL architecture from supervisor authorization through the
// final provider transport boundary. Only the last outbound network operation is
// intercepted, via the transport's own `requestFn` injection point. No
// authorization decision is mocked, no preflight is bypassed, no eligibility is
// fabricated, and no financial gate is replaced with a success fixture.
//
// Usage: node scripts/iso/qualification-rehearsal-r34.js
// Exit 0 when every rehearsal assertion holds, 1 otherwise.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const auth = require(path.join(ROOT, 'src/harness/qualification-authorization.js'));
const routeEligibility = require(path.join(ROOT, 'src/harness/route-eligibility.js'));
const qualificationException = require(path.join(ROOT, 'src/harness/qualification-exception.js'));
const qualificationRegistry = require(path.join(ROOT, 'src/harness/qualification-route-registry.js'));
const anonymousQualification = require(path.join(ROOT, 'src/harness/anonymous-qualification.js'));
const transport = require(path.join(ROOT, 'src/harness/kilo-provider-transport.js'));
const run = require(path.join(ROOT, 'scripts/iso/qualification-run.js'));

const steps = [];
function record(id, ok, detail) {
  steps.push({ id, ok, detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${id} ${detail}\n`);
}

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'r34-'));
}

// A disposable authorization, never the production artifact.
function makeAuthorization(dir, overrides = {}) {
  const keyPath = path.join(dir, 'key.bin');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, key);
  const now = Date.now();
  const payload = {
    artifact: 'kilo-anonymous-qualification-authorization',
    schemaVersion: 1,
    runId: crypto.randomUUID(),
    status: 'APPROVED',
    routeId: auth.ROUTE_ID,
    providerModelId: auth.PROVIDER_MODEL,
    endpoint: auth.ENDPOINT,
    maxCalls: auth.MAX_CALLS,
    deadlineMs: auth.DEADLINE_MS,
    singleUse: true,
    maxCostUsd: 0,
    approvedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 3600000).toISOString(),
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingArtifactSha256: crypto.createHash('sha256')
      .update(fs.readFileSync(path.join(ROOT, 'evidence/kilo-anonymous-pricing.json'))).digest('hex'),
    nonce: crypto.randomBytes(32).toString('hex'),
    ...overrides
  };
  payload.mac = crypto.createHmac('sha256', key).update(auth.canonical(payload)).digest('hex');
  const artifactPath = path.join(dir, 'authorization.json');
  fs.writeFileSync(artifactPath, JSON.stringify(payload, null, 2));
  return { artifactPath, keyPath, payload, key };
}

// The single intercepted operation. Records the request and returns a canned
// provider-shaped response. It is never reached unless every gate passed.
function interceptingTransport(sink) {
  return (options, onResponse) => {
    sink.push({ hostname: options.hostname, path: options.path, method: options.method, headers: options.headers });
    const body = JSON.stringify({
      id: 'chatcmpl-rehearsal',
      object: 'chat.completion',
      model: transport.ANONYMOUS_PROVIDER_MODEL,
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'DONE' } }],
      usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12, cost: 0 }
    });
    const response = {
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      on(event, handler) {
        if (event === 'data') handler(Buffer.from(body));
        if (event === 'end') handler();
        return this;
      }
    };
    onResponse(response);
    return { on() { return this; }, setTimeout() { return this; }, end() { return this; }, destroy() {} };
  };
}

async function main() {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumption');
  fs.mkdirSync(consumeDir, { recursive: true });
  const productionMarker = path.join(ROOT, 'evidence/qualification-consumption');
  const markersBefore = fs.readdirSync(productionMarker).length;

  // ---------------------------------------------------------------- G1 registry
  const registry = qualificationRegistry.loadQualificationRegistry();
  record('G1.1', registry.ok === true, `qualification registry ${registry.code}`);
  record('G1.2', registry.ok && registry.routes.length === 1,
    `exactly one qualification route, count=${registry.ok ? registry.routes.length : 'n/a'}`);

  // ---------------------------------------------------------------- G2 production
  const prodRegistry = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/conductor-route-registry.json'), 'utf8')).routes;
  const prodVerdict = routeEligibility.evaluateRouteEligibility({ model: auth.ROUTE_ID, registry: prodRegistry });
  record('G2.1', prodVerdict.eligible === false,
    `production eligibility refuses the route: ${prodVerdict.classification}`);
  record('G2.2', prodVerdict.classification === 'UNVERIFIED',
    `production classification=${prodVerdict.classification} reason=${prodVerdict.reason}`);

  // ---------------------------------------------------------------- G3 exception
  const exceptionAuth = makeAuthorization(tmpdir());
  const exceptionAuthVerdict = auth.loadAuthorization({
    artifactPath: exceptionAuth.artifactPath,
    keyPath: exceptionAuth.keyPath
  });
  const exceptionVerdict = qualificationException.evaluateQualificationException({
    model: auth.ROUTE_ID,
    registry: registry.routes,
    authorization: exceptionAuthVerdict,
    pricing: JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/kilo-anonymous-pricing.json'), 'utf8')),
    pricingArtifactSha256: crypto.createHash('sha256')
      .update(fs.readFileSync(path.join(ROOT, 'evidence/kilo-anonymous-pricing.json'))).digest('hex'),
    nowMs: Date.now()
  });
  record('G3.1', exceptionVerdict.ok === true, `qualification exception ${exceptionVerdict.code}`);

  // ---------------------------------------------------------------- G4 withhold
  const withhold = anonymousQualification.preflight(anonymousQualification.initialRequest());
  record('G4.1', withhold.ok === true && withhold.code === 'FINANCIAL_CONTROL_ESTABLISHED',
    `financial control established: ${withhold.code}`);
  record('G4.2', withhold.providerContacted === false, 'preflight itself contacts no provider');
  record('G4.3', qualificationRegistry.assertProductionIneligible({ routes: registry.routes }).ok === true,
    'production remains ineligible with the financial control present');

  // ---------------------------------------------------------------- G5 transport
  const sink = [];
  const dispatched = await transport.dispatchAnonymous({
    req: anonymousQualification.initialRequest(),
    timeoutMs: 5000,
    remainingMs: 5000,
    requestFn: interceptingTransport(sink)
  });
  record('G5.1', dispatched.outcome === transport.OUTCOME.CONFIRMED, `transport reached boundary, outcome=${dispatched.outcome}`);
  record('G5.2', sink.length === 1, `intercepted transport invoked exactly once, calls=${sink.length}`);
  record('G5.3', dispatched.providerContacted === true, 'transport reports providerContacted=true');
  record('G5.4', Boolean(sink[0]) && sink[0].hostname === 'ai-gateway.kilo.ai' && !sink[0].headers.authorization,
    `intercepted host=${sink[0] && sink[0].hostname} authorization header absent`);

  // ---------------------------------------------------------------- G6 preflight
  const good = makeAuthorization(dir);
  const pre = run.runPreflight({
    nowMs: Date.now(),
    artifactPath: good.artifactPath,
    keyPath: good.keyPath,
    consumeDir,
    resultsRoot: path.join(dir, 'results')
  });
  record('G6.1', pre.ok === true, `preflight ${pre.code}`);
  record('G6.2', pre.checks.every(c => c.ok), `all ${pre.checks.length} preflight checks pass`);
  record('G6.3', fs.readdirSync(consumeDir).length === 0, 'preflight consumed nothing');

  // ---------------------------------------------------------------- G7 negatives
  const expired = makeAuthorization(tmpdir(), {
    approvedAt: new Date(Date.now() - 7200000).toISOString(),
    expiresAt: new Date(Date.now() - 3600000).toISOString()
  });
  const expiredVerdict = auth.loadAuthorization({ artifactPath: expired.artifactPath, keyPath: expired.keyPath });
  record('G7.1', expiredVerdict.ok === false && expiredVerdict.code === 'AUTHORIZATION_EXPIRED',
    `expired authorization refused: ${expiredVerdict.code}`);

  const substituted = makeAuthorization(tmpdir(), { providerModelId: 'nvidia/nemotron-3.5-super-vl' });
  const subVerdict = auth.loadAuthorization({ artifactPath: substituted.artifactPath, keyPath: substituted.keyPath });
  record('G7.2', subVerdict.ok === false && subVerdict.code === 'AUTHORIZATION_MODEL',
    `model substitution refused: ${subVerdict.code}`);

  const fallback = makeAuthorization(tmpdir(), { maxCalls: 9 });
  const fbVerdict = auth.loadAuthorization({ artifactPath: fallback.artifactPath, keyPath: fallback.keyPath });
  record('G7.3', fbVerdict.ok === false && fbVerdict.code === 'AUTHORIZATION_LIMITS',
    `limit escalation refused: ${fbVerdict.code}`);

  const replayDir = tmpdir();
  const replay = makeAuthorization(replayDir);
  const replayConsume = path.join(replayDir, 'consumption');
  fs.mkdirSync(replayConsume, { recursive: true });
  const first = auth.consume(replay.payload.runId, { consumeDir: replayConsume });
  const second = auth.consume(replay.payload.runId, { consumeDir: replayConsume });
  record('G7.4', first.ok === true && second.ok === false && second.code === 'AUTHORIZATION_REPLAY',
    `replay refused: first=${first.ok} second=${second.code}`);

  const bypass = run.runQualification({ consumeDir, skipPreflight: true });
  record('G7.5', bypass.ok === false && bypass.code === 'PREFLIGHT_BYPASS_REFUSED',
    `preflight bypass refused: ${bypass.code}`);

  const noEvidence = run.runPreflight({
    nowMs: Date.now(),
    artifactPath: good.artifactPath,
    keyPath: good.keyPath,
    consumeDir,
    pricingPath: path.join(dir, 'absent-pricing.json'),
    resultsRoot: path.join(dir, 'results')
  });
  record('G7.6', noEvidence.ok === false, `missing pricing evidence stops preflight: ${noEvidence.code}`);

  // ---------------------------------------------------------------- G9 financial control
  const fc = anonymousQualification.inspectFinancialControl;
  const control = registry.record.financialControl;
  record('G9.1', fc(control).ok === true, 'financial control evidence accepted when fresh and bound');
  record('G9.2', fc({ ...control, evidenceSha256: '0'.repeat(64) }).code === 'FINANCIAL_EVIDENCE_INTEGRITY',
    'tampered evidence refused');
  record('G9.3', fc(control, Date.now() + 90000000).code === 'FINANCIAL_EVIDENCE_EXPIRED',
    'expired evidence refused');
  record('G9.4', fc({ ...control, evidenceArtifact: 'evidence/absent-control.json' }).code === 'FINANCIAL_EVIDENCE_UNAVAILABLE',
    'missing evidence refused');
  const tamperedSink = [];
  const tamperedDispatch = await transport.dispatchAnonymous({
    req: { ...anonymousQualification.initialRequest(), max_tokens: 4096 },
    timeoutMs: 5000,
    remainingMs: 5000,
    requestFn: interceptingTransport(tamperedSink)
  });
  record('G9.5', tamperedDispatch.outcome === 'DENIED_BEFORE_DISPATCH' && tamperedSink.length === 0,
    `tampered payload denied at boundary, calls=${tamperedSink.length}`);

  // ---------------------------------------------------------------- G8 production artifact
  const markersAfter = fs.readdirSync(productionMarker).length;
  record('G8.1', markersAfter === markersBefore,
    `production consumption markers unchanged, ${markersBefore} -> ${markersAfter}`);
  const activePath = path.join(ROOT, 'evidence/kilo-anonymous-qualification-authorization.json');
  record('G8.2', fs.existsSync(activePath), 'production authorization artifact still present');

  fs.rmSync(dir, { recursive: true, force: true });

  const failed = steps.filter(s => !s.ok).length;
  process.stdout.write(`\ntotal=${steps.length} pass=${steps.length - failed} fail=${failed}\n`);
  process.stdout.write(`VERDICT=${failed === 0 ? 'READY' : 'REHEARSAL_FAILED'}\n`);
  return failed === 0 ? 0 : 1;
}

main().then(code => process.exit(code)).catch(err => {
  process.stderr.write(`REHEARSAL_ERROR ${err.message}\n`);
  process.exit(1);
});
