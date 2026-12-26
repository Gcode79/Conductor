'use strict';

// Unresolved-reference disposition (Kilo F-04).
//
// The closure tracer reports every reference it could not turn into a file edge.
// This module gives each observation exactly one traceable disposition so the
// audit can distinguish a runtime input, a directory root, a dynamic join and a
// genuinely missing required dependency.
//
// A reference is never relabelled as external to make closure pass: an absent
// required reference is reported MISSING_REQUIRED and keeps closure false.

const fs = require('node:fs');
const path = require('node:path');

// Declared contracts for environment-backed inputs. Each entry states whether the
// value is required for the arm to run, when it is consulted, and how the arm
// verifies it. None of these is a file dependency.
const ENV_CONTRACTS = {
  SESSION_NAMES: {
    required: false,
    condition: 'negative-control selection; defaults to the full control set',
    verification: 'runner validates the selected control name against its own table',
    rationale: 'runtime selector, not a repository file'
  },
  NEGATIVE: {
    required: false,
    condition: 'negative-control mode; defaults to none',
    verification: 'runner refuses an unknown mode before any dispatch',
    rationale: 'runtime selector, not a repository file'
  },
  CONDUCTOR_BENCHMARK_ASSIGNMENT: {
    required: false,
    condition: 'assignment override; the accepted assignment digest is pinned in source',
    verification: 'assignment digest compared against the pinned constant',
    rationale: 'runtime input whose accepted value is pinned in code'
  },
  CONDUCTOR_BENCHMARK_RESULTS: {
    required: false,
    condition: 'results-root override; defaults to sandbox/results',
    verification: 'root must resolve inside the checkout or the run is refused',
    rationale: 'runtime path input with a confined default'
  }
};

// Paths the runners create themselves. The contract is that the path exists only
// after a run has started, so its absence before a run is expected.
const RUNTIME_GENERATED = {
  'sandbox/results/session-a': 'created by session-a-run.js before the first arm step',
  'sandbox/results': 'created by benchmark-sandbox-run.js before the first arm step',
  'sandbox/results/benchmark-broker': 'created by benchmark-broker.js as its default audit directory',
  'sandbox/fixtures/planner.cjs': 'emitted by the transport fixture as simulated guest output; never a repository file'
};

function envNameOf(target) {
  const braced = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/.exec(String(target));
  if (braced) return braced[1];
  const dotted = /process\.env\.([A-Za-z_][A-Za-z0-9_]*)/.exec(String(target));
  if (dotted) return dotted[1];
  return null;
}

function isDirectory(root, rel) {
  try {
    return fs.statSync(path.resolve(root, rel)).isDirectory();
  } catch {
    return false;
  }
}

function disposeOne(entry, root) {
  const base = {
    from: entry.from,
    kind: entry.kind,
    target: entry.target || entry.base || null,
    reason: entry.reason || null
  };

  if (entry.kind === 'env:sensitive') {
    return {
      ...base,
      class: 'ENV_SENSITIVE_REFUSED',
      required: false,
      resolved: false,
      verification: 'name refused before any value access',
      rationale: 'credential-shaped name; refused rather than resolved'
    };
  }

  if (entry.kind === 'env:external') {
    const name = envNameOf(entry.target);
    const contract = (name && ENV_CONTRACTS[name]) || null;
    return {
      ...base,
      class: 'ENV_RUNTIME_INPUT',
      required: contract ? contract.required : false,
      resolved: false,
      condition: contract ? contract.condition : 'not consulted on the default path',
      verification: contract ? contract.verification : 'absent by default; no file edge',
      rationale: contract ? contract.rationale : 'runtime input with no file identity'
    };
  }

  if (entry.kind === 'path-join-dynamic') {
    return {
      ...base,
      class: 'DYNAMIC_JOIN',
      required: false,
      resolved: false,
      verification: 'base resolved at runtime; no static file identity',
      rationale: 'path assembled from a runtime base'
    };
  }

  const rel = String(entry.target || '');
  if (isDirectory(root, rel)) {
    return {
      ...base,
      class: 'DIRECTORY_ROOT',
      required: true,
      resolved: true,
      verification: 'exists as a directory on disk',
      rationale: 'directory root, not a file dependency'
    };
  }
  if (Object.prototype.hasOwnProperty.call(RUNTIME_GENERATED, rel)) {
    return {
      ...base,
      class: 'RUNTIME_GENERATED',
      required: true,
      resolved: false,
      condition: RUNTIME_GENERATED[rel],
      verification: 'presence asserted after the run creates it',
      rationale: 'runtime-generated artifact with a declared contract'
    };
  }
  return {
    ...base,
    class: 'MISSING_REQUIRED',
    required: true,
    resolved: false,
    verification: 'absent on disk and not declared runtime-generated',
    rationale: 'required dependency with no resolution; closure stays false'
  };
}

function disposeUnresolved({ unresolved = [], root = process.cwd() } = {}) {
  return unresolved.map((entry) => disposeOne(entry, root));
}

function summarize(dispositions = []) {
  const byClass = {};
  const keys = new Set();
  let missingRequired = 0;
  for (const d of dispositions) {
    byClass[d.class] = (byClass[d.class] || 0) + 1;
    keys.add(`${d.from}|${d.kind}|${d.target}`);
    if (d.class === 'MISSING_REQUIRED') missingRequired += 1;
  }
  return {
    observations: dispositions.length,
    distinct: keys.size,
    duplicates: dispositions.length - keys.size,
    byClass,
    missingRequired,
    closureComplete: missingRequired === 0
  };
}

module.exports = {
  ENV_CONTRACTS,
  RUNTIME_GENERATED,
  disposeUnresolved,
  summarize
};
