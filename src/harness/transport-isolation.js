'use strict';

// Transport isolation (IR-04).
//
// Offline, simulated and live execution must be mechanically distinguishable. A
// child process is never handed the parent environment: it receives an
// allowlisted environment built from scratch. Live mode fails closed when any
// rehearsal seam is present, so a transport fixture, preload hook or rehearsal
// flag cannot leak into a live dispatch even if a caller sets one. The fixture
// variable is constructible only in a non-live mode.
//
// The boundary check is exact in both directions. A live run requires every
// allow to carry the LIVE boundary and confirmed provider contact; an offline
// run requires every allow to carry the SIMULATED boundary. An unrecognised
// boundary value is never read as either one.

const MODES = Object.freeze({ OFFLINE: 'OFFLINE', SIMULATED: 'SIMULATED', LIVE: 'LIVE' });

const BASE_ENV = Object.freeze([
  'PATH', 'Path', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'windir', 'COMSPEC',
  'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE',
  'OS', 'LANG', 'LC_ALL', 'TZ'
]);

const SEAM_VARS = Object.freeze([
  'CONDUCTOR_TRANSPORT_FIXTURE',
  'CONDUCTOR_REHEARSAL',
  'CONDUCTOR_REHEARSAL_REQUEST_FN',
  'CONDUCTOR_OFFLINE',
  'CONDUCTOR_SIMULATED',
  'NODE_OPTIONS',
  'NODE_PATH'
]);

const CONDUCTOR_ENV = Object.freeze([
  'CONDUCTOR_BROKER_DIR',
  'CONDUCTOR_RUN_ID',
  'CONDUCTOR_MAX_CALLS_PER_RUN',
  'CONDUCTOR_DEADLINE_MS',
  'CONDUCTOR_BENCHMARK_ASSIGNMENT',
  'CONDUCTOR_BENCHMARK_AUTHORIZATION',
  'CONDUCTOR_BROKER_READY',
  'CONDUCTOR_BENCHMARK_ARM'
]);

const FIXTURE_VAR = 'CONDUCTOR_TRANSPORT_FIXTURE';
const ALLOWED = new Set([...BASE_ENV, ...CONDUCTOR_ENV]);

function modeFor({ live = false, fixture = null } = {}) {
  if (live) return MODES.LIVE;
  return fixture ? MODES.SIMULATED : MODES.OFFLINE;
}

function seamsIn(env) {
  const source = env || {};
  return SEAM_VARS.filter((k) => source[k] !== undefined && source[k] !== '');
}

function buildChildEnv({ mode, parent = process.env, extra = {} } = {}) {
  if (!Object.values(MODES).includes(mode)) return { ok: false, code: 'MODE_UNKNOWN', env: null };
  const seams = seamsIn(parent);
  if (mode === MODES.LIVE && seams.length > 0) {
    return { ok: false, code: 'LIVE_SEAM_PRESENT', seams, env: null };
  }
  const permitted = new Set(ALLOWED);
  if (mode !== MODES.LIVE) permitted.add(FIXTURE_VAR);
  const rejected = Object.keys(extra).filter((k) => !permitted.has(k));
  if (rejected.length > 0) return { ok: false, code: 'ENV_KEY_NOT_ALLOWED', rejected, env: null };
  const env = {};
  for (const k of BASE_ENV) if (parent[k] !== undefined) env[k] = parent[k];
  for (const k of CONDUCTOR_ENV) if (parent[k] !== undefined) env[k] = parent[k];
  if (mode !== MODES.LIVE && parent[FIXTURE_VAR] !== undefined) env[FIXTURE_VAR] = parent[FIXTURE_VAR];
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined || v === null) continue;
    env[k] = String(v);
  }
  return { ok: true, code: 'ENV_ALLOWLISTED', seams: [], env };
}

function boundaryHolds(mode, records) {
  const list = Array.isArray(records) ? records : [];
  if (!Object.values(MODES).includes(mode)) return { ok: false, code: 'MODE_UNKNOWN' };
  const allows = list.filter((r) => r && r.decision === 'ALLOW');
  if (mode === MODES.LIVE) {
    if (allows.length === 0) return { ok: false, code: 'LIVE_NO_ALLOW' };
    const notLive = allows.filter((r) => r.transportBoundary !== MODES.LIVE);
    if (notLive.length > 0) return { ok: false, code: 'LIVE_BOUNDARY_NOT_LIVE', count: notLive.length };
    const unconfirmed = allows.filter((r) => r.providerContacted !== true || r.providerConfirmed !== true);
    if (unconfirmed.length > 0) return { ok: false, code: 'LIVE_PROVIDER_EVIDENCE_MISSING', count: unconfirmed.length };
    return { ok: true, code: 'LIVE_BOUNDARY_HOLDS' };
  }
  const notSimulated = allows.filter((r) => r.transportBoundary !== MODES.SIMULATED);
  if (notSimulated.length > 0) return { ok: false, code: 'OFFLINE_LIVE_EVIDENCE', count: notSimulated.length };
  return { ok: true, code: 'OFFLINE_BOUNDARY_HOLDS' };
}

module.exports = {
  MODES,
  BASE_ENV,
  SEAM_VARS,
  CONDUCTOR_ENV,
  FIXTURE_VAR,
  modeFor,
  seamsIn,
  buildChildEnv,
  boundaryHolds
};
