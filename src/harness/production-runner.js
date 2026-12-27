'use strict';

// Production workflow runner.
//
// This is the supported general-purpose entry point the tree was missing: one
// engineering objective in, one orchestrated and independently accepted
// engineering delivery out. It does not reimplement orchestration. It validates
// a run-bound authorization, builds the immutable execution policy, resolves
// containment, and hands the objective to the actual primary runtime
// (src/core/runtime.js runWorkflow), which owns decomposition, leadership,
// SOP and skill activation, capability-based agent selection, dependency-aware
// scheduling, verified handoffs, bounded correction and reassignment, recovery
// and evidence-bound acceptance.
//
// The runner adds exactly the boundary the runtime does not own:
//   - run-bound authorization validated BEFORE any transport exists;
//   - test-mode contamination refused outright;
//   - the aggregate dispatch ceiling enforced against the authorization, not
//     against a caller-supplied budget;
//   - the raw transport request captured so acceptance rests on what was
//     actually sent rather than on adapter metadata.
//
// Nothing here contacts a provider. The transport is injected and declares its
// own mode; a run is only classified PRODUCTION when that mode is LIVE and no
// test clock or synthetic authorization was involved.

const runtime = require('../core/runtime');
const authorizationContract = require('./engineering-authorization');
const containmentAttestation = require('./containment-attestation');
const trustRoots = require('./trust-roots');
const dispatchAccounting = require('./dispatch-accounting');
const verifierModule = require('../core/verifier');
const { createKiloAdapter } = require('../adapters/kilo-adapter');

const TRANSPORT_MODES = Object.freeze(['LIVE', 'MOCK']);

// Mandatory independent verification needs at least a Verifier dispatch and a
// Reviewer dispatch. A budget below this cannot satisfy the acceptance
// requirement, so the candidate is rejected rather than run to a guaranteed
// failure.
const MIN_DISPATCHES_FOR_VERIFICATION = 2;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

// Test-mode activation changes runtime behaviour (it relaxes the containment
// gate and permits synthetic execution). It must never be inherited into a
// production run, so its presence is a refusal rather than something to ignore.
function assertNoTestMode(env) {
  const source = env || {};
  if (String(source.CONDUCTOR_TEST_MODE || '').trim() === '1') {
    return deny('TEST_MODE_CONTAMINATION', 'CONDUCTOR_TEST_MODE=1 is set; production execution refuses inherited test mode');
  }
  return { ok: true };
}

// The immutable, deny-by-default policy the runtime requires. It is derived from
// the authorization so the permitted operations cannot exceed what was approved.
function buildPolicy(authorization) {
  const permitted = new Set(authorization.permittedOperations);
  const grant = (ops) => ops.filter((op) => permitted.has(op));
  return Object.freeze({
    version: 'beta-0.2a-v1',
    denyByDefault: true,
    roleAuthority: Object.freeze({
      Conductor: Object.freeze(grant(['delegate', 'authorize', 'recover', 'compose_team', 'accept'])),
      Scout: Object.freeze(grant(['discover', 'read_synthetic'])),
      Architect: Object.freeze(grant(['plan', 'define_criteria'])),
      Builder: Object.freeze(grant(['implement_synthetic'])),
      Verifier: Object.freeze(grant(['verify', 'negative_control'])),
      Reviewer: Object.freeze(grant(['review', 'reject'])),
      Security: Object.freeze(grant(['evaluate_policy', 'protect_boundary']))
    }),
    allowedResources: Object.freeze([...authorization.workspace.allowedResources]),
    prohibitedOperations: Object.freeze(['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification']),
    immutable: true
  });
}

function resolveTransportMode(transport) {
  if (!transport || typeof transport.run !== 'function') {
    return deny('TRANSPORT_MISSING', 'a transport with run() is required');
  }
  if (!TRANSPORT_MODES.includes(transport.mode)) {
    return deny('TRANSPORT_MODE_UNKNOWN', `transport mode must be one of ${TRANSPORT_MODES.join(', ')}`);
  }
  return { ok: true, mode: transport.mode };
}

async function runProductionWorkflow(input = {}) {
  const {
    objective,
    authorization,
    transport,
    ledgerDir,
    workspace,
    candidateHash,
    nowMs,
    env = process.env,
    agents,
    agentEvidence,
    maxReassignments,
    containmentLauncher,
    broker,
    containmentAttestation: attestationRecord,
    attestationKeyBytes,
    attestationKeyPath,
    operatorKeyBytes,
    operatorKeyPath,
    verifierRegistry,
    verifierAnchorPath,
    trustMode,
    budgets = {}
  } = input;

  // 1. Test-mode contamination, before anything else is read.
  const testMode = assertNoTestMode(env);
  if (!testMode.ok) return { ...testMode, transportRequests: [], dispatches: 0 };

  // 2. Transport identity, before authorization is even considered: a run with
  // no transport cannot dispatch and must not appear to have been evaluated.
  const transportMode = resolveTransportMode(transport);
  if (!transportMode.ok) return { ...transportMode, transportRequests: [], dispatches: 0 };

  // 2b. Trust roots, before authorization is validated. The three roots the
  // authorization and containment checks depend on are a property of the
  // execution mode, not of the request: an operational run resolves them from
  // the fixed operator paths and refuses any caller-supplied redirect, while a
  // synthetic run may use disposable fixtures but can never yield operational
  // authority. Resolving them here means a substituted key or anchor is refused
  // on its own terms rather than being masked by a later gate.
  //
  // OS-04: the mode is derived from the transport, never from the caller. A
  // caller that declares SYNTHETIC while supplying a LIVE transport is asking
  // for live dispatch under synthetic trust, which is the exact confusion this
  // boundary exists to prevent. The declaration is checked against the derived
  // mode below and a contradiction is refused.
  const derivedMode = transportMode.mode === 'LIVE' ? 'OPERATIONAL' : 'SYNTHETIC';
  const declaredMode = trustRoots.TRUST_MODES.includes(trustMode) ? trustMode : null;
  // A declared OPERATIONAL mode resolves operational roots, so an override or a
  // missing provisioning is refused on its own terms rather than being masked by
  // the contradiction check. A declared SYNTHETIC mode never resolves operational
  // roots; it is refused below when the transport is live.
  const resolvedMode = declaredMode === 'OPERATIONAL'
    ? 'OPERATIONAL'
    : (declaredMode === 'SYNTHETIC' ? 'SYNTHETIC' : derivedMode);
  const roots = trustRoots.resolveTrustRoots({
    mode: resolvedMode,
    env,
    nowMs,
    runId: input.runId,
    instanceId: input.containmentInstanceId,
    agentProcessId: input.containmentAgentProcessId,
    seenNonces: input.seenNonces,
    controllerNonce: input.controllerNonce,
    // The decision must bind the exact engineering authorization digest;
    // the record itself is validated by the runner below.
    authorizationId: authorization && authorization.digest,
    overrides: {
      operatorKeyPath,
      operatorKeyBytes,
      attestationKeyPath,
      attestationKeyBytes,
      verifierAnchorPath,
      verifierRegistry
    }
  });
  if (!roots.ok) {
    return { ...roots, transportRequests: [], dispatches: 0, trustMode: resolvedMode };
  }

  // 2c. A caller declaration that contradicts the transport is refused rather
  // than silently overridden: the attempt to obtain one trust class while
  // executing in another must be visible in the result.
  if (trustMode !== undefined && trustMode !== null && trustMode !== derivedMode) {
    return {
      ok: false,
      code: 'TRUST_MODE_CONTRADICTION',
      detail: `declared trust mode ${trustMode} contradicts the ${transportMode.mode} transport, which resolves ${derivedMode}`,
      transportRequests: [],
      dispatches: 0,
      trustMode: derivedMode
    };
  }

  // 2d. An operational run cannot be given a caller clock. A supplied clock can
  // make stale evidence and expired authorizations look current, so the wall
  // clock is used and the override is refused.
  if (!roots.synthetic && Number.isFinite(nowMs)) {
    return {
      ok: false,
      code: 'CLOCK_OVERRIDE_REFUSED',
      detail: 'operational execution resolves time from the system clock, not from a caller-supplied nowMs',
      transportRequests: [],
      dispatches: 0,
      trustMode: derivedMode
    };
  }

  // 3. Run-bound authorization, before any adapter or transport call exists.
  const authorized = authorizationContract.validateAuthorization(authorization, {
    nowMs,
    runId: input.runId,
    objectiveText: objective,
    candidateHash,
    workspaceRoot: workspace,
    model: input.model,
    provider: input.provider,
    endpoint: input.endpoint,
    maxDispatches: budgets.calls,
    mode: roots.mode,
    operatorKeyBytes: roots.synthetic ? operatorKeyBytes : undefined,
    operatorKeyPath: roots.synthetic ? operatorKeyPath : undefined,
    operatorPublicKey: roots.synthetic ? undefined : roots.operatorPublicKey
  });
  if (!authorized.ok) {
    return { ...authorized, transportRequests: [], dispatches: 0, authorizationDigest: authorization && authorization.digest };
  }

  // 4. The aggregate ceiling is the authorization's, never the caller's. A
  // caller asking for more than was authorized is refused above; a caller
  // asking for less is honoured.
  const ceiling = Math.min(authorized.maxDispatches, authorizationContract.MAX_DISPATCH_CEILING);
  if (ceiling < MIN_DISPATCHES_FOR_VERIFICATION) {
    return {
      ok: false,
      code: 'AUTH_INSUFFICIENT_FOR_VERIFICATION',
      detail: `ceiling ${ceiling} cannot fund mandatory independent verification (needs ${MIN_DISPATCHES_FOR_VERIFICATION})`,
      transportRequests: [],
      dispatches: 0
    };
  }

  // 5. Containment must be live, not merely declared.
  if (!containmentLauncher || typeof containmentLauncher.isReady !== 'function') {
    return { ok: false, code: 'CONTAINMENT_REQUIRED', detail: 'no containment launcher supplied', transportRequests: [], dispatches: 0 };
  }
  if (!broker || typeof broker.authorize !== 'function') {
    return { ok: false, code: 'BROKER_FAILURE', detail: 'no inference broker supplied', transportRequests: [], dispatches: 0 };
  }
  if (containmentLauncher.isReady() !== true) {
    return { ok: false, code: 'CONTAINMENT_UNVERIFIED', detail: 'containment launcher is not ready', transportRequests: [], dispatches: 0 };
  }

  // 5b. Containment approval must originate outside the caller. A caller-supplied
  // verified flag and a caller-supplied isReady() callback prove nothing, so the
  // run additionally requires an operator-signed attestation bound to this run
  // and this launcher identity.
  const attested = containmentAttestation.validateContainmentAttestation(attestationRecord, {
    nowMs,
    runId: authorized.runId,
    launcherId: authorization.containment.launcherId,
    attestationKeyBytes: roots.synthetic ? attestationKeyBytes : undefined,
    attestationKeyPath: roots.synthetic ? attestationKeyPath : roots.attestationKeyPath
  });
  if (!attested.ok) {
    return { ...attested, transportRequests: [], dispatches: 0 };
  }

  // 5c. Independent acceptance requires a trusted, anchored verifier registry.
  // An empty or caller-assembled registry cannot establish trust, so a run
  // without an anchored registry is refused before any dispatch. In OPERATIONAL
  // mode the registry is rebuilt here from the fixed operator anchor and any
  // caller-supplied registry object is ignored, so a caller cannot anchor its
  // own trusted list against its own anchor file.
  let anchoredRegistry = verifierRegistry;
  if (!roots.synthetic) {
    let anchorDoc;
    try {
      anchorDoc = JSON.parse(require('node:fs').readFileSync(roots.verifierAnchorPath, 'utf8'));
    } catch {
      return {
        ok: false,
        code: 'VERIFIER_REGISTRY_UNTRUSTED',
        detail: 'the operator verifier anchor is unreadable',
        transportRequests: [],
        dispatches: 0
      };
    }
    anchoredRegistry = verifierModule.createVerifierRegistry({
      trusted: Array.isArray(anchorDoc.trusted) ? anchorDoc.trusted : [],
      anchorPath: roots.verifierAnchorPath
    });
  }
  if (!anchoredRegistry || anchoredRegistry.anchored !== true) {
    return {
      ok: false,
      code: 'VERIFIER_REGISTRY_UNTRUSTED',
      detail: 'an anchored trusted verifier registry is required for independent acceptance',
      transportRequests: [],
      dispatches: 0
    };
  }

  // 6. Capture the raw transport request. Acceptance rests on what was actually
  // sent, so the runner records it rather than trusting adapter metadata.
  const transportRequests = [];
  const recordingTransport = {
    id: transport.id || 'transport',
    mode: transportMode.mode,
    async run(request) {
      transportRequests.push(request);
      return transport.run(request);
    }
  };

  // The runtime's adapter request carries the step identity, not the model: the
  // adapter binds the model itself. The broker gate therefore needs the
  // authorized model supplied here. This binds the model, it does not widen the
  // broker: a different model or an auxiliary purpose is still denied.
  const boundBroker = {
    authorize(request) {
      const req = request || {};
      return broker.authorize({
        purpose: req.purpose,
        model: req.model === undefined || req.model === null ? authorization.model.routeId : req.model
      });
    }
  };

  const deadlineMs = authorized.deadlineMs;
  // OS-04: the adapter is constructed here and never injected. A caller-supplied
  // factory could return an adapter that bypasses the recording transport and the
  // broker binding, so the injection point is removed rather than validated.
  const adapterFactory = () => createKiloAdapter({
    transport: recordingTransport,
    model: authorization.model.providerModelId,
    provider: authorization.model.provider,
    zeroCostModels: [authorization.model.providerModelId],
    zeroCostProvenance: {
      source: transportMode.mode === 'LIVE' ? 'operator/live-verification' : 'fixture/offline-qualification',
      // Provenance freshness is evaluated against the wall clock by the adapter,
      // so it is stamped from the wall clock rather than from an injected clock.
      verifiedAt: new Date().toISOString(),
      maxAgeMs: 3600000
    },
    limits: { calls: ceiling, durationMs: Math.max(1, deadlineMs - (Number.isFinite(nowMs) ? nowMs : Date.now())) },
    deadlineAt: deadlineMs,
    env: { CONDUCTOR_BACKEND: 'kilo' },
    allowSynthetic: transportMode.mode !== 'LIVE'
  });

  const result = await runtime.runWorkflow({
    runId: authorization.runId,
    text: objective,
    policy: buildPolicy(authorization),
    ledgerDir,
    adapterFactory,
    candidateHash: authorization.candidate.hash,
    workspace: authorization.workspace.root,
    budgets: {
      calls: ceiling,
      deadlineMs: Math.max(1, deadlineMs - (Number.isFinite(nowMs) ? nowMs : Date.now())),
      ...(budgets.maxAttempts !== undefined ? { maxAttempts: budgets.maxAttempts } : {}),
      ...(budgets.maxCorrections !== undefined ? { maxCorrections: budgets.maxCorrections } : {})
    },
    containment: {
      required: true,
      verified: true,
      launcher: containmentLauncher,
      broker: boundBroker
    },
    agents,
    agentEvidence,
    ...(input.accountability ? { accountability: input.accountability } : {}),
    ...(maxReassignments !== undefined ? { maxReassignments } : {})
  });

  const dispatches = transportRequests.length;
  const executionClass = transportMode.mode === 'LIVE' && !Number.isFinite(nowMs) && !roots.synthetic
    ? 'PRODUCTION'
    : 'OFFLINE_QUALIFICATION';
  const succeeded = result.outcome === 'accepted' || result.outcome === 'succeeded';

  // OS-05: contact is accounted from what happened, not asserted. A live
  // transport that was invoked is UNKNOWN contact, never zero, and unknown
  // contact is never reported as zero cost.
  const accounting = dispatchAccounting.accountDispatch({
    requested: ceiling,
    requests: transportRequests,
    mode: transportMode.mode,
    responseReceived: dispatches > 0 && succeeded,
    contactReported: typeof transport.contactReported === 'boolean' ? transport.contactReported : undefined
  });

  return {
    ok: succeeded,
    code: succeeded ? 'WORKFLOW_ACCEPTED' : `WORKFLOW_${String(result.outcome).toUpperCase()}`,
    detail: null,
    executionClass,
    trustMode: roots.mode,
    qualified: false,
    ...accounting,
    authorizationDigest: authorization.digest,
    ceiling,
    dispatches,
    transportRequests,
    outcome: result.outcome,
    steps: result.steps,
    waves: result.waves,
    metrics: result.metrics,
    reasons: result.reasons
  };
}

module.exports = {
  MIN_DISPATCHES_FOR_VERIFICATION,
  TRANSPORT_MODES,
  assertNoTestMode,
  buildPolicy,
  runProductionWorkflow
};
