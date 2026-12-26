'use strict';

// Persistent task ledger: hash-chained, append-only JSONL with a head
// checkpoint. State is reconstructable from the ledger alone.
// Single-writer by design (no cross-process locking) - documented limitation.
// Detects line edits (hash chain) and truncation (head checkpoint).

const fs = require('node:fs');
const path = require('node:path');
const { canonical, sha256 } = require('./canonical');

function eventHash({ seq, ev, prevHash }) {
  return sha256(canonical({ seq, ev, prevHash }));
}

function headPath(file) {
  return `${file}.head`;
}

function atomicWrite(file, content) {
  const tmp = `${file}.tmp`;
  const bak = `${file}.bak`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, content);
    try { fs.fsyncSync(fd); } catch { /* fsync unavailable under --permission */ }
  } finally {
    fs.closeSync(fd);
  }
  try {
    if (fs.existsSync(file)) fs.renameSync(file, bak);
    fs.renameSync(tmp, file);
    if (fs.existsSync(bak)) fs.rmSync(bak);
  } catch (error) {
    if (!fs.existsSync(file) && fs.existsSync(bak)) fs.renameSync(bak, file);
    try { fs.rmSync(tmp, { force: true }); } catch { /* ignore */ }
    throw error;
  }
}

function writeHead(file, record) {
  atomicWrite(headPath(file), JSON.stringify({ seq: record.seq, eventHash: record.eventHash }));
}

function readHead(file) {
  const hp = headPath(file);
  try { return JSON.parse(fs.readFileSync(hp, 'utf8')); } catch { /* missing or unreadable */ }
  // Recover a head stranded by a crash between rename steps (N4).
  try {
    const bak = `${hp}.bak`;
    if (fs.existsSync(bak)) {
      const rec = JSON.parse(fs.readFileSync(bak, 'utf8'));
      try { fs.renameSync(bak, hp); } catch { /* keep reading from bak */ }
      return rec;
    }
  } catch { /* ignore */ }
  return null;
}

// Crash recovery: if the primary is missing (died between rename steps), the
// .bak or .tmp copy is promoted instead of silently starting a fresh ledger.
function recoverPrimary(file) {
  if (fs.existsSync(file)) return false;
  if (fs.existsSync(`${file}.bak`)) { fs.renameSync(`${file}.bak`, file); return true; }
  if (fs.existsSync(`${file}.tmp`)) { fs.renameSync(`${file}.tmp`, file); return true; }
  return false;
}

// Only these event suffixes are step STATE transitions; anything else
// (e.g. step_authorized) must never alter a step's status.
// Comprehensive event/state contract. Every event type is known and every
// state change is validated: terminal states can never be reversed by any
// event sequence (requeue, completion markers, run completion included).
const KNOWN_EVENTS = new Set([
  'run_created', 'run_finished', 'step_authorized', 'step_contract_assembled', 'step_decomposed', 'step_sop_enforced', 'step_started', 'step_requeued',
  'step_succeeded', 'step_rejected', 'step_blocked', 'step_failed', 'step_interrupted',
  'step_budget_exceeded', 'step_handoff_recorded', 'step_handoff_rejected', 'step_handoff_recovered', 'step_reassigned',
  'completed_marker'
]);
const STEP_STATES = new Set(['succeeded', 'rejected', 'blocked', 'failed', 'interrupted', 'budget_exceeded']);
const STARTABLE_FROM = new Set([undefined, 'pending', 'interrupted']);
const RUN_OUTCOMES = new Set(['accepted', 'rejected', 'blocked', 'failed']);

function applyEvent(state, ev) {
  if (ev.type === 'run_created') {
    state.runCreated = true;
    state.runMeta = { runId: ev.runId, intentHash: ev.intentHash, candidateHash: ev.candidateHash, policyHash: ev.policyHash, budgetsHash: ev.budgetsHash };
  } else if (ev.type === 'step_started') state.steps[ev.stepId] = { status: 'running', dependsOn: ev.dependsOn || [] };
  else if (ev.type === 'step_requeued') { if (state.steps[ev.stepId]) state.steps[ev.stepId].status = 'pending'; }
  else if (ev.type.startsWith('step_') && STEP_STATES.has(ev.type.slice(5))) { if (state.steps[ev.stepId]) state.steps[ev.stepId].status = ev.type.slice(5); }
  else if (ev.type === 'completed_marker') state.completed[ev.key] = ev.payload;
  else if (ev.type === 'run_finished') state.runOutcome = ev.outcome;
}

function replay(events) {
  const state = { runCreated: false, steps: {}, completed: {} };
  for (const { ev } of events) applyEvent(state, ev);
  return state;
}

function transitionError(state, ev) {
  if (!ev || typeof ev.type !== 'string') return 'transition denied: event has no type';
  if (!KNOWN_EVENTS.has(ev.type)) return `transition denied: unknown event type "${ev.type}"`;

  if (ev.type === 'run_created') {
    if (state.runCreated) return 'transition denied: run already created';
    return null;
  }
  if (ev.type === 'run_finished') {
    if (!state.runCreated) return 'transition denied: run_finished before run_created';
    if (!RUN_OUTCOMES.has(ev.outcome)) return `transition denied: invalid run outcome "${ev.outcome}" (expected one of ${[...RUN_OUTCOMES].join('|')})`;
    if (state.runOutcome !== undefined) return 'transition denied: run already finished';
    if (Object.values(state.steps).some((s) => s.status === 'running')) return 'transition denied: run_finished while a step is still running';
    return null;
  }
  if (ev.type === 'step_authorized') {
    if (!state.runCreated) return 'transition denied: step_authorized before run_created';
    return state.runOutcome === undefined ? null : 'transition denied: run already finished';
  }
  // SOP enforcement is an audit record, not a status transition: it must never
  // alter a step's status, and it is locked once the run has finished.
  if (ev.type === 'step_sop_enforced') {
    if (!state.runCreated) return 'transition denied: step_sop_enforced before run_created';
    return state.runOutcome === undefined ? null : 'transition denied: run already finished';
  }
  // The assembled execution contract is an audit record written before dispatch.
  if (ev.type === 'step_contract_assembled') {
    if (!state.runCreated) return 'transition denied: step_contract_assembled before run_created';
    return state.runOutcome === undefined ? null : 'transition denied: run already finished';
  }
  // A multidisciplinary step is decomposed into discipline-specific sub-steps.
  if (ev.type === 'step_decomposed') {
    if (!state.runCreated) return 'transition denied: step_decomposed before run_created';
    return state.runOutcome === undefined ? null : 'transition denied: run already finished';
  }
  // The artifact-bound handoff is an audit record: it describes work already
  // accepted and must never alter a step's status.
  if (ev.type === 'step_handoff_recorded' || ev.type === 'step_handoff_rejected' || ev.type === 'step_handoff_recovered' || ev.type === 'step_reassigned') {
    if (!state.runCreated) return `transition denied: ${ev.type} before run_created`;
    return state.runOutcome === undefined ? null : 'transition denied: run already finished';
  }
  if (ev.type === 'completed_marker') {
    if (!state.runCreated) return 'transition denied: completion marker before run_created';
    if (state.runOutcome !== undefined) return 'transition denied: run already finished';
    const s = ev.payload && ev.payload.stepId ? state.steps[ev.payload.stepId] : null;
    if (!s || s.status !== 'succeeded') return 'transition denied: completion marker requires a succeeded step';
    return null;
  }

  // Step events require an existing run and must not outlive its completion.
  if (!state.runCreated) return 'transition denied: step event before run_created';
  if (state.runOutcome !== undefined) return 'transition denied: run already finished; step events are locked';
  const cur = state.steps[ev.stepId];
  if (typeof ev.stepId !== 'string' || ev.stepId.length === 0) return 'transition denied: step event requires a stepId';
  if (ev.type === 'step_started') {
    if (cur && !STARTABLE_FROM.has(cur.status)) return `transition denied: step ${ev.stepId} is ${cur.status}, not startable`;
    return null;
  }
  if (ev.type === 'step_requeued') {
    if (!cur || cur.status !== 'running') return `transition denied: requeue only from running (step ${ev.stepId} is ${cur ? cur.status : 'absent'})`;
    return null;
  }
  if (STEP_STATES.has(ev.type.slice(5))) {
    if (!cur) return `transition denied: step ${ev.stepId} never started`;
    if (cur.status !== 'running') return `transition denied: step ${ev.stepId} is ${cur.status}, not running`;
    return null;
  }
  return `transition denied: unhandled event ${ev.type}`;
}

function readAndVerify(file) {
  let lines;
  try {
    lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  } catch (error) {
    return { ok: false, reason: `unreadable: ${error.message}` };
  }
  const events = [];
  let prev = 'GENESIS';
  for (let i = 0; i < lines.length; i++) {
    let rec;
    try { rec = JSON.parse(lines[i]); } catch { return { ok: false, reason: `chain broken: line ${i + 1} is not JSON` }; }
    if (rec.seq !== i + 1) return { ok: false, reason: `chain broken: expected seq ${i + 1}, got ${rec.seq}` };
    if (rec.prevHash !== prev) return { ok: false, reason: `chain broken: prevHash mismatch at seq ${rec.seq}` };
    if (rec.eventHash !== eventHash(rec)) return { ok: false, reason: `hash mismatch at seq ${rec.seq}: event content was modified` };
    prev = rec.eventHash;
    events.push(rec);
  }
  const head = readHead(file);
  const last = events[events.length - 1];
  if (head) {
    // The head is a lower-bound prefix checkpoint (N2): a lagging head is
    // tolerated (crash between append and head write), but truncation or
    // rollback below the checkpoint is not.
    if (!last || last.seq < head.seq) {
      return { ok: false, reason: `truncation detected: ledger tail (seq ${last ? last.seq : 0}) precedes head checkpoint (seq ${head.seq})` };
    }
    const anchor = events[head.seq - 1];
    if (!anchor || anchor.eventHash !== head.eventHash) {
      return { ok: false, reason: `rollback detected: head checkpoint (seq ${head.seq}) does not match ledger at that position` };
    }
  }
  // Replay validation: the recorded sequence must satisfy the same transition
  // matrix that append enforces (Findings B/H consistency).
  let replayState = { runCreated: false, steps: {}, completed: {} };
  for (const rec of events) {
    const err = transitionError(replayState, rec.ev);
    if (err) return { ok: false, reason: `invalid event sequence at seq ${rec.seq}: ${err}` };
    applyEvent(replayState, rec.ev);
  }
  return { ok: true, events };
}

function createLedger({ dir, runId }) {
  if (!dir || !runId) throw new Error('ledger requires dir and runId');
  // runId becomes part of a filesystem path: allowlist it to prevent traversal.
  if (!/^[A-Za-z0-9._-]+$/.test(runId) || runId.includes('..')) {
    throw new Error(`invalid runId "${runId}": only [A-Za-z0-9._-] allowed, no path separators or ".."`);
  }
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${runId}.jsonl`);
  recoverPrimary(file);
  const events = [];
  let state = { runCreated: false, steps: {}, completed: {} };
  let invalidReason = null;

  if (fs.existsSync(file)) {
    const loaded = readAndVerify(file);
    if (!loaded.ok) invalidReason = `existing ledger is invalid: ${loaded.reason}`;
    else {
      events.push(...loaded.events);
      state = replay(events);
      // Reconcile a lagging head checkpoint after a crash or failed head write.
      const last = events[events.length - 1];
      const head = last ? readHead(file) : null;
      if (last && (!head || head.seq < last.seq)) {
        try { writeHead(file, last); } catch { /* remains a lower bound */ }
      }
    }
  }

  function append(ev) {
    if (invalidReason) return { ok: false, reason: `${invalidReason}; refusing to append` };
    const tErr = transitionError(state, ev);
    if (tErr) return { ok: false, reason: tErr };
    const prevHash = events.length ? events[events.length - 1].eventHash : 'GENESIS';
    const seq = events.length + 1;
    const record = { seq, ev, prevHash, eventHash: eventHash({ seq, ev, prevHash }) };
    try {
      fs.appendFileSync(file, JSON.stringify(record) + '\n');
    } catch (error) {
      return { ok: false, reason: `ledger write failed: ${error.message}` };
    }
    // Memory tracks the durable file first; a failed head write leaves only a
    // lagging checkpoint, which load() reconciles and the next append repairs.
    events.push(record);
    applyEvent(state, ev);
    try { writeHead(file, record); } catch { /* head lags; reconciled on next load/append */ }
    return { ok: true, seq, eventHash: record.eventHash };
  }

  function hasCompleted(key) {
    return Object.prototype.hasOwnProperty.call(state.completed, key);
  }

  function stepStatus(stepId) {
    return state.steps[stepId] ? state.steps[stepId].status : null;
  }

  function markCompleted(key, payload) {
    if (hasCompleted(key)) return { ok: false, reason: `duplicate execution: idempotency key ${key} already completed` };
    return append({ type: 'completed_marker', key, payload });
  }

  function recoverAnalysis() {
    const requeued = [];
    for (const [stepId, s] of Object.entries(state.steps)) {
      if (s.status !== 'running') continue;
      const missing = (s.dependsOn || []).filter((d) => !state.steps[d] || state.steps[d].status !== 'succeeded');
      if (missing.length > 0) {
        return { ok: false, reason: `inconsistent state: running step ${stepId} but missing dependency record ${missing.join(', ')}`, requeued: [] };
      }
      requeued.push(stepId);
    }
    return { ok: true, requeued };
  }

  function recover() {
    const analysis = recoverAnalysis();
    if (!analysis.ok) return analysis;
    for (const stepId of analysis.requeued) {
      const r = append({ type: 'step_requeued', stepId });
      if (!r.ok) return { ok: false, reason: r.reason, requeued: [] };
    }
    return { ok: true, requeued: analysis.requeued };
  }

  function load() {
    if (invalidReason) return { ok: false, reason: invalidReason, events: [], state: null };
    const result = { ok: true, events: [...events], state };
    if (Object.values(state.steps).some((s) => s.status === 'running')) result.recoverResult = recoverAnalysis();
    return result;
  }

  return { file, append, load, recover, hasCompleted, markCompleted, stepStatus };
}

module.exports = { createLedger, canonical, sha256 };
