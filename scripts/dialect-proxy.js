'use strict';

// dialect-proxy.js — local stripping proxy between Kilo and the model
// provider endpoint (omniroute on 127.0.0.1:20128 by default).
//
// Why: the schema conversion seam lives inside Kilo/omniroute, and both
// pass custom extension keys (the zapier `negatable` class) through to
// Gemini verbatim, where one such key rejects the whole request. This
// proxy deletes exactly those violation-class keys from tool parameter
// schemas in flight (src/core/schema-dialect.js), leaving standard
// JSON Schema vocabulary for the downstream conversion. Servers stay
// ENABLED — no quarantine deviation needed on this path.
//
//   Kilo --(OpenAI chat completions)--> dialect-proxy --> omniroute --> Gemini
//
// Request bodies are buffered (JSON chat payloads), sanitized, and
// forwarded; responses (including SSE streams) are pooled through
// untouched. Every strip is logged as a count + first paths (tool names
// and schema paths only — never headers, bodies, or keys).
//
// Phase 4a pacing (opt-in --pace-ms): forwarded request *starts* are
// spaced at least paceMs apart (FIFO slots reserved on arrival; only
// the forward is delayed, responses untouched). Observed failure
// shape on free quota: chain-link dispatches (primary -> builder ->
// verifier -> reviewer) burst within the same credential minute and
// later links cool; spacing starts spreads spend across minute
// windows. Positive waits log as `PACE wait_ms=N`.
//
// Usage:
//   node scripts/dialect-proxy.js [--port 20129] [--host 127.0.0.1]
//                                 [--upstream http://127.0.0.1:20128] [--pace-ms <ms>]
// Point the Kilo provider baseURL at http://127.0.0.1:20129/v1 for the
// duration of a run (the combined-run wrapper does this under backup/
// restore; see Phase 3b notes in docs/DOCTOR.md).

const http = require('node:http');
const { stripDialectViolations } = require('../src/core/schema-dialect.js');

const MAX_BODY_BYTES = 16 * 1024 * 1024;
const MAX_STRIP_LOG_PATHS = 3;

// Pure body transform (unit-tested): sanitize tool parameter schemas in
// an OpenAI-style chat payload. Returns { body, stripped } where
// stripped entries are { tool, path } with path rooted at the tool's
// parameters (e.g. 'parameters.properties.limit.negatable').
function sanitizeRequestBody(obj) {
  const stripped = [];
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.tools)) {
    return { body: obj, stripped };
  }
  const body = { ...obj, tools: obj.tools.map((tool, ti) => {
    if (!tool || typeof tool !== 'object') return tool;
    const next = { ...tool };
    const targets = [];
    if (tool.function && typeof tool.function === 'object' && tool.function.parameters && typeof tool.function.parameters === 'object') {
      targets.push({ holder: next, key: 'function', params: tool.function.parameters, toolName: tool.function.name || tool.name });
    }
    if (tool.parameters && typeof tool.parameters === 'object') {
      targets.push({ holder: next, key: null, params: tool.parameters, toolName: tool.name });
    }
    for (const t of targets) {
      const { schema, stripped: paths } = stripDialectViolations(t.params, 'parameters');
      for (const p of paths) stripped.push({ tool: t.toolName || `(tools[${ti}])`, path: p });
      if (t.key === 'function') next.function = { ...tool.function, parameters: schema };
      else next.parameters = schema;
    }
    return next;
  }) };
  return { body, stripped };
}

// FIFO pacing gate (Phase 4a): each acquire() reserves the next start
// slot at least paceMs after the previous one. Slots are assigned
// synchronously in arrival order (no overtaking); the returned promise
// resolves after the wait (immediately when pacing is off or the slot
// is now). Only positive waits are reported via onPace. Exported for
// deterministic unit tests (mock timers) that need no sockets.
function createPaceGate(paceMs, onPace) {
  const pace = Number.isFinite(paceMs) && paceMs > 0 ? Math.floor(paceMs) : 0;
  let nextSlotAt = 0;
  return function acquirePaceSlot() {
    if (pace === 0) return Promise.resolve(0);
    const now = Date.now();
    const slot = Math.max(now, nextSlotAt);
    nextSlotAt = slot + pace;
    const wait = slot - now;
    if (wait <= 0) return Promise.resolve(0);
    if (onPace) onPace(wait);
    return new Promise((resolve) => setTimeout(() => resolve(wait), wait));
  };
}

function createProxyServer({ upstream, onStrip, paceMs = 0, onPace } = {}) {
  const upstreamUrl = new URL(upstream || 'http://127.0.0.1:20128');
  const acquirePaceSlot = createPaceGate(paceMs, onPace);
  const server = http.createServer((req, res) => {
    // Client-gone signal for the gate wait: the response socket closing
    // before we forward. (req.destroyed is NOT usable here — after the
    // buffered body is consumed the request stream auto-destroys, which
    // would make every paced forward silently bail.)
    let clientGone = false;
    res.on('close', () => { clientGone = true; });
    const failForward = () => {
      if (!res.headersSent && !res.writableEnded) res.writeHead(502, { 'content-type': 'application/json' });
      if (!res.writableEnded) res.end(JSON.stringify({ error: { message: 'dialect-proxy: upstream unavailable' } }));
    };
    const startForward = async (bodyBuf) => {
      await acquirePaceSlot();
      if (clientGone || res.writableEnded) return null;
      const headers = { ...req.headers, host: upstreamUrl.host };
      if (bodyBuf) {
        headers['content-length'] = Buffer.byteLength(bodyBuf);
        delete headers['transfer-encoding'];
      }
      const up = http.request({
        hostname: upstreamUrl.hostname,
        port: upstreamUrl.port,
        path: req.url,
        method: req.method,
        headers,
      }, (upRes) => {
        res.writeHead(upRes.statusCode || 502, upRes.headers);
        upRes.pipe(res);
      });
      up.on('error', () => {
        if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'dialect-proxy: upstream unavailable' } }));
      });
      if (bodyBuf) { up.write(bodyBuf); up.end(); }
      return up;
    };

    const wantsJson = req.method === 'POST' && /application\/json/i.test(req.headers['content-type'] || '');
    if (!wantsJson) {
      startForward(null).then((up) => { if (up) req.pipe(up); }).catch(failForward);
      return;
    }

    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size <= MAX_BODY_BYTES) chunks.push(c); });
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) {
        res.writeHead(413, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'dialect-proxy: request body too large' } }));
        return;
      }
      let outBody = Buffer.concat(chunks).toString('utf8');
      try {
        const parsed = JSON.parse(outBody);
        const { body, stripped } = sanitizeRequestBody(parsed);
        if (stripped.length > 0) {
          outBody = JSON.stringify(body);
          if (onStrip) onStrip(stripped);
        }
      } catch { /* not JSON after all — forward untouched */ }
      startForward(outBody).catch(failForward);
    });
  });
  return server;
}

function parseArgs(argv) {
  const args = { port: 20129, host: '127.0.0.1', upstream: 'http://127.0.0.1:20128', paceMs: 0, help: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port' && argv[i + 1]) args.port = Number(argv[++i]) || args.port;
    else if (argv[i] === '--host' && argv[i + 1]) args.host = argv[++i];
    else if (argv[i] === '--upstream' && argv[i + 1]) args.upstream = argv[++i];
    else if (argv[i] === '--pace-ms' && argv[i + 1]) args.paceMs = Math.max(0, Number(argv[++i]) || 0);
    else if (argv[i] === '--help' || argv[i] === '-h') args.help = true;
    else { console.error(`unknown argument: ${argv[i]}`); args.help = true; }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('usage: node scripts/dialect-proxy.js [--port 20129] [--host 127.0.0.1] [--upstream http://127.0.0.1:20128] [--pace-ms <ms>]');
    return 0;
  }
  const server = createProxyServer({
    upstream: args.upstream,
    paceMs: args.paceMs,
    onPace: (waitMs) => console.log(`PACE wait_ms=${waitMs}`),
    onStrip: (stripped) => {
      const shown = stripped.slice(0, MAX_STRIP_LOG_PATHS).map((s) => `${s.tool}:${s.path}`).join(' ');
      console.log(`STRIP count=${stripped.length} ${shown}${stripped.length > MAX_STRIP_LOG_PATHS ? ` (+${stripped.length - MAX_STRIP_LOG_PATHS} more)` : ''}`);
    },
  });
  server.listen(args.port, args.host, () => {
    console.log(`DIALECT_PROXY listening http://${args.host}:${args.port} -> ${args.upstream}${args.paceMs > 0 ? ` pace_ms=${args.paceMs}` : ''}`);
  });
  return 0;
}

if (require.main === module) {
  main();
}

module.exports = { sanitizeRequestBody, createProxyServer, createPaceGate, parseArgs };
