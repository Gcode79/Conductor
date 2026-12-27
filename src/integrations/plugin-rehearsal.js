'use strict';

// Explicit offline qualification only. This entry point cannot supply a live
// adapter, operational authorization, protected keys, broker, or transport.
// Do not mutate the host's test-mode environment to make an invocation pass.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { previewObjective } = require('./plugin-preview');
const { runWorkflow } = require('../core/runtime');
const { createLedger } = require('../core/ledger');
const { canonical, sha256 } = require('../core/canonical');
const { basePolicy } = require('../harness/benchmark');
const { createMockAdapter } = require('../adapters/mock-adapter');

const CALL_CEILING = 12;
const DEADLINE_MS = 10000;
const ROOT = path.resolve(__dirname, '../..');
let active = false;

function resultBase() {
  return {
    executionClass: 'OFFLINE_REHEARSAL',
    operationalReady: false,
    acceptance: 'SYNTHETIC_ONLY',
    independentAcceptance: 'NOT_EVALUATED',
    nativeHostQualification: 'NOT_VERIFIED',
    dispatches: 0,
    simulatedDispatches: 0,
    providerContact: 'NO',
    costUsd: 0
  };
}

function deny(code) {
  return { ...resultBase(), ok: false, code };
}

function ownEvidenceDirectory() {
  // No caller-selected destination. New ledger files are confined to a fresh
  // child of the existing repository evidence directory. Never follow a
  // substituted evidence-directory symlink or create a host configuration.
  const root = fs.realpathSync(ROOT);
  const evidence = path.join(root, 'evidence');
  const stat = fs.lstatSync(evidence);
  if (!stat.isDirectory() || stat.isSymbolicLink() || fs.realpathSync(evidence) !== evidence) {
    throw new Error('REHEARSAL_EVIDENCE_PATH_UNTRUSTED');
  }
  return fs.mkdtempSync(path.join(evidence, 'plugin-rehearsal-'));
}

function freezePolicy() {
  const policy = basePolicy();
  for (const key of Object.keys(policy.roleAuthority)) Object.freeze(policy.roleAuthority[key]);
  Object.freeze(policy.roleAuthority);
  Object.freeze(policy.allowedResources);
  Object.freeze(policy.prohibitedOperations);
  return Object.freeze(policy);
}

async function rehearseObjective(request, { signal, maxSimulatedDispatches = CALL_CEILING } = {}) {
  if (!Number.isSafeInteger(maxSimulatedDispatches) || maxSimulatedDispatches < 1 ||
      maxSimulatedDispatches > CALL_CEILING) return deny('REHEARSAL_CALL_CEILING_REFUSED');
  if (process.env.CONDUCTOR_TEST_MODE !== '1') return deny('REHEARSAL_MODE_REQUIRED');
  const planned = previewObjective(request);
  if (!planned.ok) return deny(planned.code);
  if (signal?.aborted) return deny('REHEARSAL_ABORTED');
  if (active) return deny('REHEARSAL_BUSY');

  active = true;
  let runId, directory;
  let simulatedDispatches = 0;
  try {
    const objective = Object.getOwnPropertyDescriptor(request, 'objective').value.trim();
    directory = ownEvidenceDirectory();
    runId = crypto.randomUUID();
    const adapter = createMockAdapter({});
    const started = performance.now();
    const boundedAdapter = {
      execute(req) {
        // Also enforce a cap at the adapter boundary, including decomposition
        // substeps. The runtime's simulated budgets remain unchanged.
        if (signal?.aborted || process.env.CONDUCTOR_TEST_MODE !== '1' ||
            simulatedDispatches >= maxSimulatedDispatches || performance.now() - started >= DEADLINE_MS) {
          return { status: 'denied', error: 'REHEARSAL_BUDGET_OR_MODE_REFUSED',
            artifacts: [], claims: [], consumption: { calls: 0, tokens: 0, durationMs: 0, bytes: 0 } };
        }
        simulatedDispatches += 1;
        return adapter.execute(req);
      }
    };
    const budgets = { maxAttempts: 2, maxCorrections: 1, calls: maxSimulatedDispatches,
      steps: 12, tokens: 1200, deadlineMs: DEADLINE_MS };
    const result = await runWorkflow({
      runId, text: objective, policy: freezePolicy(),
      // A synthetic candidate is the exact preview, not a source-tree hash.
      ledgerDir: directory, candidateHash: planned.planDigest,
      workspace: 'beta-0.2a/synthetic',
      adapterFactory: () => boundedAdapter,
      testMode: true,
      budgets
    });
    const ledger = createLedger({ dir: directory, runId });
    const loaded = ledger.load();
    const meta = loaded.state?.runMeta;
    if (!loaded.ok || !loaded.state || loaded.state.runOutcome !== result.outcome ||
        meta?.runId !== runId || meta.intentHash !== planned.objectiveDigest ||
        meta.candidateHash !== planned.planDigest || meta.budgetsHash !== sha256(canonical(budgets)) ||
        !loaded.events.some(r => r.ev.type === 'run_created') ||
        !loaded.events.some(r => r.ev.type === 'run_finished')) {
      return { ...deny('REHEARSAL_LEDGER_UNVERIFIED'), runId, simulatedDispatches };
    }
    const contracts = loaded.events.filter(r => r.ev.type === 'step_contract_assembled').map(({ ev }) => ({
      stepId: ev.stepId, roleId: ev.leadershipRole, sopId: ev.sopId, digest: ev.contractDigest,
      skills: [...ev.skills]
    }));
    const accepted = result.outcome === 'accepted' && !signal?.aborted;
    return {
      ...resultBase(), ok: accepted, code: accepted ? 'REHEARSAL_ACCEPTED' : signal?.aborted ? 'REHEARSAL_ABORTED' : 'REHEARSAL_BLOCKED',
      runId, objectiveDigest: planned.objectiveDigest, planDigest: planned.planDigest,
      candidateIdentity: 'SYNTHETIC_PLAN_DIGEST', outcome: result.outcome,
      simulatedDispatches, simulatedDispatchCeiling: maxSimulatedDispatches, contracts,
      evidence: {
        ledger: path.relative(ROOT, ledger.file).replace(/\\/g, '/'),
        sha256: crypto.createHash('sha256').update(fs.readFileSync(ledger.file)).digest('hex'),
        events: loaded.events.length
      }
    };
  } catch {
    // Never expose arbitrary exceptions, host paths, raw objective or secrets.
    return { ...deny('REHEARSAL_FAILED'), ...(runId ? { runId } : {}), simulatedDispatches };
  } finally {
    active = false;
  }
}

module.exports = { rehearseObjective, CALL_CEILING };
