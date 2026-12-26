'use strict';

// Local context index (Priority 2).
//
// Zero-cost, zero-dependency, in-process. No embeddings, no vector database, no
// network. Retrieval is deterministic token overlap over a symbol index, with a
// hard context budget that never drops mandatory instructions or security
// boundaries.

const fs = require('node:fs');
const path = require('node:path');

const MANDATORY = Object.freeze(['SECURITY', 'AUTHORIZATION', 'BOUNDARY']);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length > 2);
}

function symbolsOf(source) {
  const out = [];
  const re = /(?:function|class|const)\s+([A-Za-z_$][\w$]*)/g;
  let m;
  while ((m = re.exec(source)) !== null) out.push(m[1]);
  return out;
}

// Build an index over an explicit file list. The caller supplies the files so
// indexing never walks an unbounded tree.
function buildIndex({ root, files } = {}) {
  if (!root || !Array.isArray(files)) {
    return { ok: false, code: 'INDEX_INPUT_INVALID', detail: 'root and files are required', entries: [] };
  }
  const entries = [];
  for (const rel of files) {
    let source;
    try {
      source = fs.readFileSync(path.join(root, rel), 'utf8');
    } catch {
      continue;
    }
    entries.push({
      rel,
      tokens: tokenize(source),
      symbols: symbolsOf(source),
      bytes: Buffer.byteLength(source)
    });
  }
  return { ok: true, code: 'INDEX_BUILT', detail: null, entries, root };
}

function scoreEntry(entry, queryTokens) {
  let score = 0;
  const seen = new Set(entry.tokens);
  for (const t of queryTokens) if (seen.has(t)) score += 1;
  for (const t of queryTokens) if (entry.symbols.some((s) => s.toLowerCase() === t)) score += 3;
  return score;
}

// Select files for a task under a byte budget. Mandatory files are always
// included and are never evicted by the budget.
function selectContext({ index, query, budgetBytes, mandatory = [] } = {}) {
  if (!index || !index.ok) return { ok: false, code: 'INDEX_REQUIRED', detail: null, selected: [], dropped: [] };
  const queryTokens = tokenize(query);
  const ranked = index.entries
    .map((e) => ({ rel: e.rel, score: scoreEntry(e, queryTokens), bytes: e.bytes }))
    .sort((a, b) => (b.score - a.score) || (a.rel < b.rel ? -1 : 1));

  const limit = Number.isInteger(budgetBytes) && budgetBytes > 0 ? budgetBytes : Infinity;
  const selected = [];
  const dropped = [];
  let used = 0;

  const mandatorySet = new Set(mandatory);
  for (const rel of mandatory) {
    const hit = ranked.find((r) => r.rel === rel);
    if (hit) {
      selected.push(hit.rel);
      used += hit.bytes;
    }
  }
  for (const r of ranked) {
    if (mandatorySet.has(r.rel)) continue;
    if (r.score === 0) { dropped.push(r.rel); continue; }
    if (used + r.bytes > limit) { dropped.push(r.rel); continue; }
    selected.push(r.rel);
    used += r.bytes;
  }
  return { ok: true, code: 'CONTEXT_SELECTED', detail: null, selected, dropped, usedBytes: used, budgetBytes: limit };
}

// A git diff names the files that changed, so a long run can refresh only what
// moved instead of re-indexing everything.
function refreshFromDiff({ index, changedFiles } = {}) {
  if (!index || !index.ok) return { ok: false, code: 'INDEX_REQUIRED', detail: null, stale: [] };
  const changed = new Set(Array.isArray(changedFiles) ? changedFiles : []);
  const stale = index.entries.filter((e) => changed.has(e.rel)).map((e) => e.rel);
  return { ok: true, code: 'CONTEXT_REFRESHED', detail: null, stale: stale.sort() };
}

// A checkpoint is the durable part of a long run: decisions, unresolved
// requirements and unresolved findings survive compression.
function createCheckpoint({ runId, phase, decisions = [], openRequirements = [], findings = [] } = {}) {
  return {
    schemaVersion: 1,
    runId: runId || null,
    phase: phase || null,
    decisions: decisions.map((d) => ({ id: d.id, choice: d.choice, supersededBy: d.supersededBy || null })),
    openRequirements: [...openRequirements],
    findings: findings.map((f) => ({ id: f.id, severity: f.severity, resolved: Boolean(f.resolved) })),
    createdAt: 'deterministic'
  };
}

function restoreCheckpoint(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, code: 'CHECKPOINT_INVALID', detail: 'not valid JSON' };
  }
  if (!parsed || parsed.schemaVersion !== 1) {
    return { ok: false, code: 'CHECKPOINT_INVALID', detail: 'unsupported schema' };
  }
  return { ok: true, code: 'CHECKPOINT_RESTORED', state: parsed };
}

// Compression must never drop a mandatory instruction or an unresolved item.
function compress({ checkpoint, budgetItems } = {}) {
  if (!checkpoint) return { ok: false, code: 'CHECKPOINT_REQUIRED', detail: null };
  const limit = Number.isInteger(budgetItems) && budgetItems > 0 ? budgetItems : Infinity;
  const kept = [];
  const dropped = [];
  for (const d of checkpoint.decisions) {
    if (kept.length < limit) kept.push(d); else dropped.push(d.id);
  }
  return {
    ok: true,
    code: 'CONTEXT_COMPRESSED',
    detail: null,
    kept,
    dropped,
    preserved: {
      openRequirements: checkpoint.openRequirements,
      unresolvedFindings: checkpoint.findings.filter((f) => !f.resolved).map((f) => f.id),
      mandatory: [...MANDATORY]
    }
  };
}

module.exports = {
  MANDATORY,
  tokenize,
  symbolsOf,
  buildIndex,
  selectContext,
  refreshFromDiff,
  createCheckpoint,
  restoreCheckpoint,
  compress
};
