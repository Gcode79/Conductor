'use strict';

// Sandbox-local HTTP-to-file shim with trusted run-id propagation (r25).
//
// Runs INSIDE Windows Sandbox with Networking disabled. Kilo speaks HTTP, so it
// cannot reach the host file broker directly. This shim accepts Kilo's HTTP
// request on loopback, writes it into the broker's file queue on the mapped
// results folder, waits for the host broker's reply, and returns it as HTTP.
//
// Difference from sandbox/fixtures/http-shim.js (preserved unchanged, frozen):
// that shim forwards the caller's body verbatim and sets only `id`, so in
// LIVE+ANONYMOUS every request would be refused RUN_ID_MISMATCH because Kilo's
// OpenAI client sends no run id. This shim takes the run id from TRUSTED
// RUN-SPECIFIC CONFIGURATION — a file the supervisor writes into the run's
// results directory before the broker starts — and stamps it on the forwarded
// body. The caller body is never the source of authorization identity:
//
//   - a caller-supplied runId that differs from the trusted value is refused
//     locally with 403 RUN_ID_MISMATCH and is NOT forwarded;
//   - a caller-supplied runId that matches is overwritten with the trusted value
//     so the forwarded body carries exactly one, supervisor-issued run id;
//   - every other caller field is still forwarded untouched, so the broker can
//     refuse caller-supplied authorization claims itself.
//
// The shim still performs NO authorization. The host broker remains the sole
// authority and independently enforces run id, model, budget, token and
// fallback limits.
//
// Usage: node http-shim-r25.js [--port 18081] [--broker C:\Conductor\results\broker]
//                              [--run-id-file C:\Conductor\results\run-id.txt]

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { readTrustedRunId, decide, describeIncoming } = require('./shim-runid');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const PORT = Number(arg('--port', '18081'));
const BROKER = arg('--broker', 'C:\\Conductor\\results\\broker');
const RUN_ID_FILE = arg('--run-id-file', path.join(path.dirname(BROKER), 'run-id.txt'));
const IN_DIR = path.join(BROKER, 'in');
const OUT_DIR = path.join(BROKER, 'out');
const WAIT_MS = Number(arg('--wait', '25000'));

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Trusted run-specific configuration. Read once at startup: if it is absent,
// unreadable or not a v4 UUID the shim refuses to start rather than serving
// requests it cannot bind to an authorized run.
const RUN_ID = readTrustedRunId(RUN_ID_FILE);
if (!RUN_ID) {
  console.error(JSON.stringify({ fatal: 'run-id', code: 'RUN_ID_UNAVAILABLE', detail: RUN_ID_FILE }));
  process.exit(1);
}

fs.mkdirSync(IN_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

let seq = 0;

function nextId() {
  seq += 1;
  return `shim-${process.pid}-${Date.now()}-${seq}`;
}

function writeRequest(id, body) {
  const p = path.join(IN_DIR, `${id}.json`);
  fs.writeFileSync(p, JSON.stringify(body), { encoding: 'utf8' });
  return p;
}

// Every decision is recorded next to the queue so a refusal is visible in the
// run's evidence instead of only in the caller's error text.
function logDecision(entry) {
  try {
    fs.appendFileSync(path.join(BROKER, 'shim-decisions.jsonl'), `${JSON.stringify(entry)}\n`, 'utf8');
  } catch { /* evidence logging must never break mediation */ }
}

function waitForReply(id) {
  const p = path.join(OUT_DIR, `${id}.json`);
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    if (fs.existsSync(p)) {
      try {
        let raw = fs.readFileSync(p, 'utf8');
        if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
        return JSON.parse(raw);
      } catch {
        // partially written; retry
      }
    }
    const until = Date.now() + 50;
    while (Date.now() < until) { /* spin */ }
  }
  return null;
}

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    let body;
    try {
      body = raw.length ? JSON.parse(raw) : {};
    } catch (e) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, code: 'MALFORMED_REQUEST', detail: 'shim could not parse body' }));
      return;
    }

    // A caller may not assert a run id. A differing claim is refused here and
    // never reaches the queue; a matching claim is replaced by the trusted value.
    // The payload decision is delegated to shim-runid.decide(), which refuses an
    // unauthorized model, purpose or task before substituting the authorized
    // contract, so unrelated traffic is never converted into an approved request.
    const id = nextId();
    const decision = decide(body, RUN_ID, id);
    logDecision({
      id,
      action: decision.action,
      code: decision.code,
      model: body && body.model,
      purpose: body && body.purpose,
      messageCount: body && Array.isArray(body.messages) ? body.messages.length : null,
      diagnostics: decision.action === 'forward' ? undefined : describeIncoming(body),
      at: new Date().toISOString()
    });
    if (decision.action !== 'forward') {
      res.writeHead(decision.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        ok: false,
        code: decision.code,
        detail: 'request refused by the sandbox shim before forwarding',
        runId: RUN_ID
      }));
      return;
    }
    const forwarded = decision.body;
    writeRequest(id, forwarded);

    const reply = waitForReply(id);
    if (reply === null) {
      res.writeHead(504, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, code: 'BROKER_TIMEOUT', detail: 'no broker reply', id }));
      return;
    }
    const status = reply.ok ? 200 : 403;
    const wantsStream = body && body.stream === true;
    let payload = reply;
    if (reply.ok && req.url && req.url.indexOf('/chat/completions') !== -1) {
      const message = { role: 'assistant', content: reply.content };
      if (Array.isArray(reply.tool_calls) && reply.tool_calls.length) {
        message.tool_calls = reply.tool_calls;
        message.content = null;
      }
      const finish = reply.finish_reason || (message.tool_calls ? 'tool_calls' : 'stop');
      const created = Math.floor(Date.now() / 1000);
      const cmplId = `chatcmpl-${reply.id}`;

      if (wantsStream) {
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive'
        });
        const chunk = (delta, finishReason) => ({
          id: cmplId,
          object: 'chat.completion.chunk',
          created,
          model: reply.model,
          choices: [{ index: 0, delta, finish_reason: finishReason }]
        });
        res.write(`data: ${JSON.stringify(chunk({ role: 'assistant', content: message.tool_calls ? null : message.content }, null))}\n\n`);
        if (message.tool_calls) {
          res.write(`data: ${JSON.stringify(chunk({ tool_calls: message.tool_calls.map((t, i) => Object.assign({ index: i }, t)) }, null))}\n\n`);
        }
        res.write(`data: ${JSON.stringify(chunk({}, finish))}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }

      payload = {
        id: cmplId,
        object: 'chat.completion',
        created,
        model: reply.model,
        choices: [{ index: 0, message, finish_reason: finish }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        conductor: {
          decision: reply.code,
          purpose: reply.purpose,
          deterministic: reply.deterministic,
          providerContacted: reply.providerContacted,
          runId: reply.runId
        }
      };
    }
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  });
});

server.on('error', (e) => {
  console.error(`shim bind failed: ${e.code}`);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  const bound = server.address().port;
  console.log(`shim listening 127.0.0.1:${bound} broker=${BROKER} runId=${RUN_ID}`);
});
