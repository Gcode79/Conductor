'use strict';

// Shared helpers for the benchmark broker and runners (leaf module).
//
// This module must stay dependency-free (no shim, transport or broker
// requires): runners load it at top level, and benchmark-broker.js
// transitively loads sandbox/fixtures/benchmark-shim.js, whose contract
// reads its assignment file at LOAD time. Loading the shim early in a
// runner process (before CONDUCTOR_BENCHMARK_ASSIGNMENT is set for the
// host preflight) caches a null-task contract and fails E0.5 — observed
// live in C-010 attempt 3. Keep this file leaf-only.

// Deadline clock: deadlineMs runs from the first request arrival, not
// from broker spawn. Guest cold-start latency before that request
// (sandbox boot tail, synchronous `kilo models`, kilo launch) must not
// burn the inference budget — both C-010 live arms died this way
// (broker STOP at spawn+120 s, zero requests drained, guest kilo only
// just launched). The startup cap bounds idle waiting for request #1.
function createBrokerClock({ startupCapMs = Number(process.env.CONDUCTOR_BROKER_STARTUP_CAP_MS || 600000), deadlineMs = 120000 } = {}) {
  let firstRequestAt = null;
  return {
    observeRequest(now, drained) {
      if (drained > 0 && firstRequestAt === null) firstRequestAt = now;
    },
    expired(now, startedAt) {
      if (firstRequestAt !== null) return now > firstRequestAt + deadlineMs;
      return now > startedAt + startupCapMs;
    },
    remainingMs(now) {
      if (firstRequestAt === null) return deadlineMs;
      return Math.max(0, firstRequestAt + deadlineMs - now);
    },
    firstRequestAt: () => firstRequestAt
  };
}

// Transport-boundary gate for the runners' S5.3/E5.3 checks: offline runs
// must be SIMULATED (fixture transport), live runs must be LIVE (real
// dispatch, no fixture). Zero allows pass vacuously — the refusal itself
// is recorded by S5.2/E5.2. (Previously both gates demanded SIMULATED
// unconditionally, so a successful live allow would have failed them.)
function transportBoundaryGateOk(allows, live) {
  const expected = live ? 'LIVE' : 'SIMULATED';
  return allows.every((e) => e.transportBoundary === expected);
}

module.exports = { createBrokerClock, transportBoundaryGateOk };
