'use strict';

// Benchmark results-root discovery.
//
// The two arms write to different directories and the CLI must find both without
// depending on the process working directory. The declared inventory is the only
// authority: a root is never inferred, never taken from an environment variable
// and never substituted by the caller. `sandbox/results/session-a` is nested
// inside `sandbox/results`, so enumeration deduplicates by run identity instead
// of counting a run twice.
//
// Statuses are explicit so an absent or unreadable root is reported rather than
// silently skipped: PRESENT, MISSING, UNREADABLE.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const evidence = require('./benchmark-evidence');

const DECLARED_ROOTS = Object.freeze([
  Object.freeze({ id: 'session-b', arm: 'B', rel: 'sandbox/results' }),
  Object.freeze({ id: 'session-a', arm: 'A', rel: 'sandbox/results/session-a' })
]);

const PRESENT = 'PRESENT';
const MISSING = 'MISSING';
const UNREADABLE = 'UNREADABLE';

const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '');

// Containment uses the platform's own path comparison. Lowercasing first would
// make a case-only sibling look contained on a case-sensitive filesystem. The
// predicate is imported rather than copied so root and run confinement cannot
// drift apart.
const isInside = evidence.isInside;

// Resolve every declared root against the checkout root. A root that is not a
// bounded relative path, that resolves outside the checkout, or that collides
// with another root is refused before any directory is read.
function resolveRoots({
  root,
  declared = DECLARED_ROOTS,
  exists = fs.existsSync,
  readdir = fs.readdirSync,
  realpath = fs.realpathSync
} = {}) {
  const errors = [];
  const rootAbs = path.resolve(root);
  let rootReal;
  try {
    rootReal = realpath(rootAbs);
  } catch {
    // A checkout root that cannot be resolved cannot bound anything, so the
    // resolution fails closed rather than comparing against a lexical path.
    return { ok: false, roots: [], errors: ['ROOT_UNRESOLVABLE: checkout root cannot be resolved'], present: 0 };
  }
  const roots = [];
  const claimed = new Map();

  for (const d of declared) {
    if (!evidence.isSafeRelativePath(d.rel)) {
      errors.push(`ROOT_NOT_RELATIVE: ${d.id} rel=${JSON.stringify(d.rel)}`);
      continue;
    }
    const abs = path.join(rootAbs, ...d.rel.split('/'));
    let real;
    try {
      real = realpath(abs);
    } catch {
      real = abs;
    }
    const realNorm = norm(real);
    if (!isInside(rootReal, real)) {
      errors.push(`ROOT_ESCAPES_CHECKOUT: ${d.id} -> ${real}`);
      continue;
    }
    if (claimed.has(realNorm)) {
      errors.push(`ROOT_AMBIGUOUS: ${d.id} and ${claimed.get(realNorm)} resolve to the same directory`);
      continue;
    }
    claimed.set(realNorm, d.id);

    let status = PRESENT;
    let reason = null;
    if (!exists(abs)) {
      status = MISSING;
      reason = 'ROOT_ABSENT';
    } else {
      try {
        readdir(abs);
      } catch {
        status = UNREADABLE;
        reason = 'ROOT_UNREADABLE';
      }
    }
    roots.push({ id: d.id, arm: d.arm, rel: d.rel, path: abs, status, reason, nested: false, nestedIn: null });
  }

  // Nesting is recorded, never treated as an error: the nested root is a
  // legitimate second arm, and deduplication happens at enumeration.
  for (const a of roots) {
    for (const b of roots) {
      if (a === b) continue;
      const an = norm(a.path);
      const bn = norm(b.path);
      if (an !== bn && isInside(b.path, a.path)) {
        a.nested = true;
        a.nestedIn = b.id;
      }
    }
  }

  return {
    ok: errors.length === 0,
    roots,
    errors,
    rootReal,
    present: roots.filter((r) => r.status === PRESENT).length
  };
}

// Enumerate run directories from every present root. Only direct `run-*`
// children are runs, so the nested root's own directory is never mistaken for a
// run. A run identity reachable from two roots is counted once and reported as a
// duplicate with both roots named.
function enumerateRuns({
  root,
  declared = DECLARED_ROOTS,
  exists = fs.existsSync,
  readdir = fs.readdirSync,
  realpath = fs.realpathSync,
  statSync = fs.statSync,
  readFile = fs.readFileSync
} = {}) {
  const resolved = resolveRoots({ root, declared, exists, readdir, realpath });
  const errors = [...resolved.errors];
  if (!resolved.ok) return { ...resolved, runs: [], duplicates: [], conflicts: [] };

  const runs = [];
  const duplicates = [];
  const conflicts = [];
  const seen = new Map();
  const digestOf = (dir) => {
    try {
      return crypto.createHash('sha256').update(readFile(path.join(dir, 'benchmark-execution.json'))).digest('hex');
    } catch {
      return null;
    }
  };

  for (const r of resolved.roots) {
    if (r.status !== PRESENT) continue;
    let entries;
    try {
      entries = readdir(r.path);
    } catch {
      r.status = UNREADABLE;
      r.reason = 'ROOT_UNREADABLE';
      continue;
    }
    for (const name of [...entries].filter((n) => n.startsWith('run-')).sort()) {
      const dir = path.join(r.path, name);
      let stat;
      try {
        stat = statSync(dir);
      } catch {
        continue;
      }
      if (!stat.isDirectory()) continue;
      // A run directory reached through a junction or symlink would make every
      // artifact inside it look contained, so the run root itself is confined.
      let runReal;
      try {
        runReal = realpath(dir);
      } catch {
        runReal = dir;
      }
      if (!isInside(resolved.rootReal || path.resolve(root), runReal)) {
        errors.push(`RUN_ESCAPES_CHECKOUT: ${name} in ${r.id}`);
        continue;
      }
      if (seen.has(name)) {
        // A run identity reachable from two roots is counted once, but the two
        // copies must agree. Discarding the second copy would drop its verdict
        // from the aggregate, so a differing or unreadable copy is a conflict.
        const firstRootId = seen.get(name);
        const firstRoot = resolved.roots.find((x) => x.id === firstRootId);
        const firstDigest = digestOf(path.join(firstRoot.path, name));
        const secondDigest = digestOf(dir);
        const identical = firstDigest !== null && firstDigest === secondDigest;
        duplicates.push({ runId: name, rootId: r.id, firstRootId, identical });
        if (!identical) conflicts.push({ runId: name, rootId: r.id, firstRootId });
        continue;
      }
      seen.set(name, r.id);
      runs.push({ runId: name, rootId: r.id, arm: r.arm, dir });
    }
  }

  for (const c of conflicts) {
    errors.push(`ROOT_DUPLICATE_CONFLICT: run ${c.runId} differs between ${c.firstRootId} and ${c.rootId}`);
  }
  return { ...resolved, ok: errors.length === 0, errors, runs, duplicates, conflicts };
}

module.exports = {
  DECLARED_ROOTS,
  PRESENT,
  MISSING,
  UNREADABLE,
  resolveRoots,
  enumerateRuns
};
