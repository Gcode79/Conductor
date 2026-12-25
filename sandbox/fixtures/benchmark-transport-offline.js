'use strict';

// Offline transport for the governed benchmark session.
//
// This is the single interception point. Everything above it — the runtime, the
// containment gate, the inference broker, the Kilo adapter, its financial gate,
// deadline and call budget — runs for real. Only the final provider network
// operation is replaced, and it is replaced by a recorded synthetic response, so
// the number of real provider network operations is zero by construction and is
// reported as such.
//
// The event shape matches what scripts/iso/kilo-transport.js emits, so the
// adapter's parsing, cost accounting and completion checks are exercised
// unmodified.

const stats = { runs: 0, providerNetworkOps: 0, intercepted: 0, byRole: {} };

function stepFinish(timestamp, input, output) {
  return { type: 'step_finish', timestamp, part: { tokens: { input, output }, cost: 0 } };
}

function run({ model, agent, task, role, workspace, deadlineAt, timeoutMs }) {
  stats.runs += 1;
  stats.intercepted += 1;
  stats.byRole[role] = (stats.byRole[role] || 0) + 1;

  const t0 = Date.now();
  const events = [];

  if (role === 'Builder') {
    events.push({
      type: 'tool_use',
      timestamp: t0 + 5,
      part: {
        tool: 'write',
        state: {
          input: { command: 'write planner.js' },
          output: 'wrote planner.js (dependency-aware task planner)'
        }
      }
    });
    events.push({
      type: 'tool_use',
      timestamp: t0 + 10,
      part: {
        tool: 'bash',
        state: {
          input: { command: 'node --test planner.test.js' },
          output: 'tests 6 pass 6 fail 0'
        }
      }
    });
    events.push({ type: 'text', timestamp: t0 + 15, part: { text: 'Implemented the dependency-aware task planner with cycle detection.' } });
    events.push(stepFinish(t0 + 20, 120, 60));
  } else if (role === 'Reviewer') {
    events.push({ type: 'text', timestamp: t0 + 5, part: { text: 'REVIEW: ACCEPT — planner satisfies the dependency-aware contract.' } });
    events.push(stepFinish(t0 + 10, 80, 20));
  } else {
    events.push({ type: 'text', timestamp: t0 + 5, part: { text: `${role} completed its contracted step for the dependency-aware task planner.` } });
    events.push(stepFinish(t0 + 10, 60, 30));
  }

  return {
    exitCode: 0,
    killed: null,
    model,
    agent,
    role,
    workspace,
    deadlineAt,
    timeoutMs,
    events
  };
}

function reset() {
  stats.runs = 0;
  stats.providerNetworkOps = 0;
  stats.intercepted = 0;
  stats.byRole = {};
}

function snapshot() {
  return { runs: stats.runs, providerNetworkOps: stats.providerNetworkOps, intercepted: stats.intercepted, byRole: { ...stats.byRole } };
}

module.exports = { run, stats: snapshot, reset, INTERCEPTED: true };
