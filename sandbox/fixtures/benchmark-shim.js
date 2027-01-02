'use strict';

// Benchmark-specific sandbox shim (r49).
//
// A SEPARATE contract from the frozen r46 qualification shim. http-shim-r25.js
// and shim-runid.js are preserved unchanged and are not required by this file;
// the qualification task they authorize ("Create proof.txt ...") is not the
// benchmark assignment, so reusing them would either refuse every benchmark
// request or force a modification to a frozen artifact.
//
// What is identical to r46: the shim performs NO authorization of its own. It
// takes the run id from trusted run-specific configuration written by the
// supervisor, refuses a caller-supplied run id that disagrees, stamps the trusted
// value, and forwards into the host broker's file queue. The host broker remains
// the sole authority for model, purpose, budget, deadline and dispatch.
//
// What differs: the authorized task is the benchmark assignment, read from the
// assignment file rather than hardcoded, and the accepted wire shapes are the
// same two the r46 shim accepts (exact plain string, or the two-part typed form
// with one quote wrapper and a bounded environment block).
//
// Usage: node benchmark-shim.js [--port 18081] [--broker <dir>]
//                               [--run-id-file <file>] [--assignment <file>]

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const PORT = Number(arg('--port', '18081'));
const BROKER = arg('--broker', 'C:\\Conductor\\results\\broker');
const RUN_ID_FILE = arg('--run-id-file', path.join(path.dirname(BROKER), 'run-id.txt'));
const ASSIGNMENT_FILE = arg('--assignment', process.env.CONDUCTOR_BENCHMARK_ASSIGNMENT || 'C:\\Conductor\\fixtures\\benchmark-assignment.json');
const IN_DIR = path.join(BROKER, 'in');
const OUT_DIR = path.join(BROKER, 'out');
const WAIT_MS = Number(arg('--wait', '25000'));

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const AUTHORIZED_MODEL = 'kilo/nvidia/nemotron-3.5-super-vl:free';
const AUTHORIZED_PURPOSE = 'primary';
const ENV_OPEN = '<environment_details>';
const ENV_CLOSE = '</environment_details>';
const ENV_MAX_BLOCK = 512;
const ENV_MAX_LINES = 8;
const ENV_LINE = /^[A-Za-z][A-Za-z0-9 _-]{0,40}: \S.{0,199}$/;

function readTrustedRunId(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim();
    return UUID_V4.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

function readAssignment(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return typeof parsed.task === 'string' && parsed.task.length > 0 ? parsed.task : null;
  } catch {
    return null;
  }
}

const RUN_ID = readTrustedRunId(RUN_ID_FILE);
// When this file is required as a contract module by the benchmark broker, a
// missing run-id file must not kill the requiring process; the broker supplies
// the run id from its own environment and refuses per request instead.
if (!RUN_ID && require.main === module) {
  console.error(JSON.stringify({ fatal: 'run-id', code: 'RUN_ID_UNAVAILABLE', detail: RUN_ID_FILE }));
  process.exit(1);
}

const AUTHORIZED_TASK = readAssignment(ASSIGNMENT_FILE);
if (!AUTHORIZED_TASK && require.main === module) {
  console.error(JSON.stringify({ fatal: 'assignment', code: 'ASSIGNMENT_UNAVAILABLE', detail: ASSIGNMENT_FILE }));
  process.exit(1);
}

const QUOTED_TASK = `"${AUTHORIZED_TASK}"`;

fs.mkdirSync(IN_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

let seq = 0;
function nextId() {
  seq += 1;
  return `bench-shim-${process.pid}-${Date.now()}-${seq}`;
}

function isTextPart(part) {
  if (!part || typeof part !== 'object' || Array.isArray(part)) return false;
  const keys = Object.keys(part).sort();
  return keys.length === 2 && keys[0] === 'text' && keys[1] === 'type'
    && part.type === 'text' && typeof part.text === 'string';
}

function parseEnvironmentBlock(text) {
  if (typeof text !== 'string' || text.length > ENV_MAX_BLOCK) return { ok: false };
  const prefix = `\n\n${ENV_OPEN}\n`;
  if (!text.startsWith(prefix)) return { ok: false };
  let inner = text.slice(prefix.length);
  if (inner.endsWith(`\n${ENV_CLOSE}`)) inner = inner.slice(0, inner.length - ENV_CLOSE.length - 1);
  else if (inner.endsWith(ENV_CLOSE)) inner = inner.slice(0, inner.length - ENV_CLOSE.length);
  else return { ok: false };
  const lines = inner.split('\n');
  if (lines.length === 0 || lines.length > ENV_MAX_LINES) return { ok: false };
  for (const line of lines) if (!ENV_LINE.test(line)) return { ok: false };
  return { ok: true, detail: { length: text.length, lines: lines.length, keys: lines.map((l) => l.slice(0, l.indexOf(':'))) } };
}

function normalizeUserContent(content) {
  if (typeof content === 'string') {
    return content === AUTHORIZED_TASK
      ? { ok: true, task: content, environment: null }
      : { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  }
  if (!Array.isArray(content) || content.length !== 2) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  const [taskPart, envPart] = content;
  if (!isTextPart(taskPart) || !isTextPart(envPart)) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  if (taskPart.text !== QUOTED_TASK) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  const environment = parseEnvironmentBlock(envPart.text);
  if (!environment.ok) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  return { ok: true, task: AUTHORIZED_TASK, environment: environment.detail };
}

function isAuthorizedModel(model) {
  if (typeof model !== 'string' || model.length === 0) return false;
  if (model === AUTHORIZED_MODEL) return true;
  const slash = model.indexOf('/');
  return slash > 0 && model.slice(slash + 1) === AUTHORIZED_MODEL;
}

function authorizeIncoming(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, code: 'PAYLOAD' };
  if (!isAuthorizedModel(body.model)) return { ok: false, code: 'MODEL_NOT_AUTHORIZED' };
  if (body.purpose !== undefined && body.purpose !== AUTHORIZED_PURPOSE) {
    return { ok: false, code: 'PURPOSE_NOT_AUTHORIZED' };
  }
  const messages = Array.isArray(body.messages) ? body.messages : null;
  if (!messages) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  const user = messages.filter((m) => m && m.role === 'user');
  if (user.length !== 1) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  const normalized = normalizeUserContent(user[0].content);
  if (!normalized.ok) return { ok: false, code: normalized.code };
  return { ok: true, task: normalized.task, environment: normalized.environment };
}

function describeIncoming(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { shape: body === null ? 'null' : Array.isArray(body) ? 'array' : typeof body };
  }
  const messages = Array.isArray(body.messages) ? body.messages : null;
  const user = messages ? messages.filter((m) => m && m.role === 'user') : [];
  const normalized = user.length === 1 ? normalizeUserContent(user[0].content) : { ok: false };
  return {
    keys: Object.keys(body).sort(),
    model: body.model === undefined ? null : String(body.model),
    purpose: body.purpose === undefined ? null : String(body.purpose),
    messageCount: messages ? messages.length : null,
    roles: messages ? messages.map((m) => (m && m.role) || null) : null,
    userMessageCount: user.length,
    taskExactMatch: normalized.ok === true,
    environment: normalized.ok ? normalized.environment : null
  };
}

function decide(body, trustedRunId, id) {
  if (typeof trustedRunId !== 'string' || !UUID_V4.test(trustedRunId)) {
    return { action: 'refuse', code: 'RUN_ID_UNAVAILABLE', status: 500 };
  }
  if (body && typeof body === 'object' && body.runId !== undefined && body.runId !== trustedRunId) {
    return { action: 'refuse', code: 'RUN_ID_MISMATCH', status: 403 };
  }
  const authorized = authorizeIncoming(body);
  if (!authorized.ok) return { action: 'refuse', code: authorized.code, status: 403 };
  // The broker is the sole authority for purpose, budget and deadline, and it
  // refuses a dispatch that carries no purpose. Kilo never sends one, so the
  // authorized purpose is stamped here from the contract, never from the caller.
  const forwarded = Object.assign({}, body, { id, runId: trustedRunId, purpose: AUTHORIZED_PURPOSE });
  delete forwarded.stream;
  delete forwarded.stream_options;
  return { action: 'forward', code: 'FORWARDED', status: 200, body: forwarded };
}

function writeRequest(id, body) {
  const p = path.join(IN_DIR, `${id}.json`);
  // Atomic publish (tmp + rename): the broker drains IN_DIR every 100 ms
  // and must never observe a partially written request (observed in the
  // C-010 broker test race -> spurious BROKER_ERROR refusal).
  const tmp = path.join(IN_DIR, `.${id}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(body), { encoding: 'utf8' });
  fs.renameSync(tmp, p);
  return p;
}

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
      } catch { /* partially written; retry */ }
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
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, code: 'MALFORMED_REQUEST' }));
      return;
    }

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
      res.end(JSON.stringify({ ok: false, code: decision.code, detail: 'refused by benchmark shim', runId: RUN_ID }));
      return;
    }

    writeRequest(id, decision.body);
    const reply = waitForReply(id);
    if (reply === null) {
      res.writeHead(504, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, code: 'BROKER_TIMEOUT', id }));
      return;
    }
    const status = reply.ok ? 200 : 403;
    const message = { role: 'assistant', content: reply.content };
    if (Array.isArray(reply.tool_calls) && reply.tool_calls.length) {
      message.tool_calls = reply.tool_calls;
      message.content = null;
    }
    const finish = reply.finish_reason || (message.tool_calls ? 'tool_calls' : 'stop');
    // Kilo requests a stream and parses SSE; a plain JSON body is discarded as
    // "no assistant message". The frozen r46 shim answers this the same way.
    if (reply.ok && body && body.stream === true) {
      const created = Math.floor(Date.now() / 1000);
      const cmplId = `chatcmpl-${reply.id}`;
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
    const payload = {
      id: `chatcmpl-${reply.id}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: reply.model,
      choices: [{ index: 0, message, finish_reason: finish }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      conductor: {
        decision: reply.code,
        purpose: reply.purpose,
        providerContacted: reply.providerContacted,
        runId: reply.runId
      }
    };
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  });
});

server.on('error', (e) => {
  console.error(`shim bind failed: ${e.code}`);
  process.exit(1);
});

// The contract functions above are also consumed directly by the benchmark
// broker, which must be able to require this module without starting a listener.
if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => {
    const bound = server.address().port;
    console.log(`benchmark shim listening 127.0.0.1:${bound} broker=${BROKER} runId=${RUN_ID}`);
  });
}

module.exports = {
  authorizeIncoming,
  describeIncoming,
  decide,
  normalizeUserContent,
  AUTHORIZED_PURPOSE,
  AUTHORIZED_MODEL,
  RUN_ID
};
