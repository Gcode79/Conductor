'use strict';

// Dependency scheduling: deterministic DAG construction, cycle detection,
// topological waves, and idempotency keys. Pure, no I/O.

const { sha256 } = require('./canonical');

function buildDag(steps) {
  if (!Array.isArray(steps) || steps.length === 0) {
    return { ok: false, reason: 'empty step list', waves: [], cyclePath: null };
  }
  const byId = new Map();
  for (const s of steps) {
    if (!s || typeof s.id !== 'string' || s.id.length === 0) {
      return { ok: false, reason: 'step missing id', waves: [], cyclePath: null };
    }
    if (byId.has(s.id)) return { ok: false, reason: `duplicate step id: ${s.id}`, waves: [], cyclePath: null };
    byId.set(s.id, s);
  }
  for (const s of steps) {
    for (const dep of s.dependsOn || []) {
      if (!byId.has(dep)) {
        return { ok: false, reason: `unknown dependency "${dep}" of step "${s.id}"`, waves: [], cyclePath: null };
      }
    }
  }

  // Kahn's algorithm over sorted ids for determinism.
  const ids = [...byId.keys()].sort();
  const indegree = new Map(ids.map((id) => [id, (byId.get(id).dependsOn || []).length]));
  const dependents = new Map(ids.map((id) => [id, []]));
  for (const id of ids) {
    for (const dep of byId.get(id).dependsOn || []) dependents.get(dep).push(id);
  }
  const waves = [];
  let frontier = ids.filter((id) => indegree.get(id) === 0);
  while (frontier.length > 0) {
    waves.push(frontier);
    const next = [];
    for (const id of frontier) {
      for (const child of dependents.get(id)) {
        indegree.set(child, indegree.get(child) - 1);
        if (indegree.get(child) === 0) next.push(child);
      }
    }
    frontier = next.sort();
  }

  const processed = waves.flat().length;
  if (processed !== ids.length) {
    return { ok: false, reason: 'cycle detected: no dispatch permitted', waves: [], cyclePath: findCycle(byId) };
  }
  return { ok: true, reason: 'acyclic', waves, cyclePath: null };
}

function findCycle(byId) {
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map([...byId.keys()].map((k) => [k, WHITE]));
  const stack = [];
  // Iterative DFS with explicit frames: recursion depth would equal
  // the longest dependency chain, so a degenerate cyclic chain threw
  // RangeError instead of reporting the cycle. Traversal order, color
  // transitions, and the returned path are identical to the recursive
  // form (sorted roots, dependencies in listed order, first
  // back-edge wins).
  for (const root of [...byId.keys()].sort()) {
    if (color.get(root) !== WHITE) continue;
    const frames = [{ id: root, nextDep: 0 }];
    color.set(root, GRAY);
    stack.push(root);
    while (frames.length > 0) {
      const frame = frames[frames.length - 1];
      const deps = byId.get(frame.id).dependsOn || [];
      if (frame.nextDep >= deps.length) {
        frames.pop();
        stack.pop();
        color.set(frame.id, BLACK);
        continue;
      }
      const dep = deps[frame.nextDep++];
      if (color.get(dep) === GRAY) {
        const start = stack.indexOf(dep);
        return [...stack.slice(start), dep];
      }
      if (color.get(dep) === WHITE) {
        color.set(dep, GRAY);
        stack.push(dep);
        frames.push({ id: dep, nextDep: 0 });
      }
    }
  }
  return null;
}

function idempotencyKey({ runId, stepId, inputHash, attempt }) {
  // JSON array encoding: unambiguous regardless of characters in the fields.
  return sha256(JSON.stringify([runId, stepId, inputHash, attempt]));
}

module.exports = { buildDag, idempotencyKey };
